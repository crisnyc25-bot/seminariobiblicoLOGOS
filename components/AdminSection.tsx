import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { UserProfile, ExpenseRecord, HistoricalRecord, AdmissionApplication, TabType } from '../types';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { exportJsonToExcel } from '../services/excelExportService';
import { CLASSES_BY_YEAR } from '../constants';
import { youtubeCacheService, ManagedModulePlaylist } from '../services/youtubeCacheService';
import AdmissionsInbox from './AdmissionsInbox';
import AdminAnalytics from './AdminAnalytics';
import AdminStudentReports from './AdminStudentReports';
import AdminPlaylistsManager from './AdminPlaylistsManager';
import AdminInstitutionalSettings from './AdminInstitutionalSettings';
import AdminValidationsManager from './AdminValidationsManager';
import AdminScholarshipsManager from './AdminScholarshipsManager';
import AnnualRotationSchedule from './AnnualRotationSchedule';
import BulkPromotionModal from './BulkPromotionModal';
import MaintenanceScreen from './MaintenanceScreen';
import { PushNotificationSettings, StaffPushBroadcastCard } from './PushNotificationSettings';
import SqlScriptBox from './SqlScriptBox';
import AdminAuditLogPanel from './AdminAuditLogPanel';
import AdminCmsPanel, { AdminSubTabId } from './AdminCmsPanel';
import { SQL_MIGRATIONS_CATALOG } from '../services/sqlMigrationsCatalog';
import { useInstitutionalSettings, useSiteCmsConfig, saveMaintenanceSettings, loadInstitutionalSettings } from '../services/settingsService';
import { 
  Users, 
  Wallet, 
  History, 
  Plus, 
  Search, 
  Edit2, 
  Save, 
  X, 
  TrendingUp, 
  TrendingDown, 
  DollarSign,
  UserPlus,
  Phone,
  Mail,
  Fingerprint,
  Calendar,
  FileDown,
  GraduationCap,
  RotateCcw,
  Layers,
  AlertCircle,
  CheckCircle2,
  CheckCircle,
  Info,
  Filter,
  Inbox,
  BarChart3,
  FileText,
  Youtube,
  Unlock,
  Sliders,
  ShieldCheck,
  Trash2,
  Wrench,
  Eye,
  Sparkles,
  AlertTriangle,
  Award,
  BadgePercent,
  CalendarRange,
  Database,
  Download,
  ShieldAlert
} from 'lucide-react';

interface AdminSectionProps {
  allUsers: UserProfile[];
  onRefreshUsers: () => void;
  initialEditingUser?: UserProfile | null;
  onClearInitialEditingUser?: () => void;
  currentUserRole?: 'student' | 'teacher' | 'admin';
  currentUserId?: string;
  currentUserIsGeneralAdmin?: boolean;
  onGeneralAdminClaimed?: () => void;
  onPlaylistsUpdated?: () => void;
}

const MAINTENANCE_VERSE_PRESETS = [
  '«Todo lo que hagáis, hacedlo de corazón, como para el Señor» — Colosenses 3:23',
  '«Si Jehová no edificare la casa, en vano trabajan los que la edifican» — Salmos 127:1',
  '«Estad firmes y constantes, creciendo en la obra del Señor siempre» — 1 Corintios 15:58',
];

const AdminSection: React.FC<AdminSectionProps> = ({ 
  allUsers, 
  onRefreshUsers,
  initialEditingUser,
  onClearInitialEditingUser,
  currentUserRole = 'teacher',
  currentUserId,
  currentUserIsGeneralAdmin = false,
  onGeneralAdminClaimed,
  onPlaylistsUpdated
}) => {
  const instSettings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const adminHeaderCopy = cms.portal.sectionHeaders?.[TabType.ADMINISTRATION];
  const [activeSubTab, setActiveSubTab] = useState<AdminSubTabId>(currentUserRole === 'admin' ? 'cms' : 'users');
  const [searchTerm, setSearchTerm] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'student' | 'teacher' | 'admin'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'level' | 'admission_year'>('name');

  // Filtros avanzados para alumnos
  const [filterAdmissionYear, setFilterAdmissionYear] = useState<string>('all');
  const [filterGroupLevel, setFilterGroupLevel] = useState<string>('all');
  const [filterAcademicStatus, setFilterAcademicStatus] = useState<string>('all');
  const [filterStudentType, setFilterStudentType] = useState<string>('all');
  const [filterCurriculumRound, setFilterCurriculumRound] = useState<string>('all');
  const [filterPendingEarlier, setFilterPendingEarlier] = useState<boolean>(false);

  const [isEditingUser, setIsEditingUser] = useState<UserProfile | null>(null);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [isBulkPromotionOpen, setIsBulkPromotionOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info' | 'warning', text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Estados para finanzas
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [historicalData, setHistoricalData] = useState<HistoricalRecord[]>([]);
  const [totalIncome, setTotalIncome] = useState(0);
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [isAddingIncome, setIsAddingIncome] = useState(false);
  const [isAddingHistory, setIsAddingHistory] = useState(false);

  // Estados para sistema/sync y salud SQL
  const [isSyncingYoutube, setIsSyncingYoutube] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string>('');
  const [syncResult, setSyncResult] = useState<{ updated: number, errors: number, skipped: number } | null>(null);
  const [lastSyncDate, setLastSyncDate] = useState<string | null>(null);
  const [schemaHealth, setSchemaHealth] = useState<{
    checkedAt: string;
    allHealthy: boolean;
    checks: Array<{ id: string; label: string; table: string; column: string; category: string; ok: boolean; detail: string }>;
    memoryFallbacksActive: string[];
  } | null>(null);
  const [isCheckingSchema, setIsCheckingSchema] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);

  // Estados exclusivos de Administrador General
  const [generalAdminIds, setGeneralAdminIds] = useState<string[]>([]);
  const [hasAnyGeneralAdmin, setHasAnyGeneralAdmin] = useState<boolean>(true);
  const [isClaimingGeneralAdmin, setIsClaimingGeneralAdmin] = useState<boolean>(false);
  const [deleteTargetStudent, setDeleteTargetStudent] = useState<UserProfile | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState<string>('');
  const [isDeletingStudent, setIsDeletingStudent] = useState<boolean>(false);

  const [maintMode, setMaintMode] = useState<boolean>(Boolean(instSettings.maintenance_mode));
  const [maintMessage, setMaintMessage] = useState<string>(
    instSettings.maintenance_message ||
      'Estamos realizando mejoras en nuestra plataforma para seguir sirviéndote con excelencia académica y espiritual.'
  );
  const [maintVerse, setMaintVerse] = useState<string>(
    instSettings.maintenance_verse ||
      '«Todo lo que hagáis, hacedlo de corazón, como para el Señor» — Colosenses 3:23'
  );
  const [isSavingMaintenance, setIsSavingMaintenance] = useState<boolean>(false);
  const [showMaintenancePreview, setShowMaintenancePreview] = useState<boolean>(false);

  // Formulario de usuario unificado
  const [userForm, setUserForm] = useState({
    email: '',
    password: '',
    full_name: '',
    role: 'student' as 'student' | 'teacher' | 'admin',
    is_general_admin: false,
    rut: '',
    phone: '',
    city: '',
    church_name: '',
    pastor_reference: '',
    emergency_contact: '',
    year_level: 4,
    current_module_index: 0,
    // Trayectoria académica y modalidad (Fase 1)
    student_type: 'regular' as 'regular' | 'auditor' | 'graduate',
    admission_year: '' as number | string,
    admission_date: '',
    billing_start_date: '',
    billing_end_date: '',
    current_group_level: 4,
    curriculum_round: 1,
    academic_status: 'active' as 'active' | 'suspended' | 'withdrawn' | 'graduated',
    curriculum_plan_version: 'PLAN_6_YEARS',
    academic_notes: '',
    unlocked_years: [] as number[],
    unlocked_modules: [] as string[],
  });

  // Formulario de gasto
  const [expenseForm, setExpenseForm] = useState({
    description: '',
    amount: 0,
    category: 'Plataformas',
    date: new Date().toISOString().split('T')[0],
    year: new Date().getFullYear()
  });

  // Formulario de ingreso
  const [incomeForm, setIncomeForm] = useState({
    description: '',
    amount: 0,
    user_id: '',
    category: 'Mensualidad',
    date: new Date().toISOString().split('T')[0]
  });

  // Formulario de historia
  const [historyForm, setHistoryForm] = useState({
    year: new Date().getFullYear() - 1,
    total_income: 0,
    total_expenses: 0,
    summary: ''
  });

  const [financeCategoryFilter, setFinanceCategoryFilter] = useState('all');
  const [financeYearFilter, setFinanceYearFilter] = useState('all');

  // Cerrar modales con tecla Escape
  const closeAllModals = useCallback(() => {
    setIsCreatingUser(false);
    setIsEditingUser(null);
    setModalError(null);
    setIsAddingExpense(false);
    setIsAddingHistory(false);
    setIsAddingIncome(false);
    setDeleteTargetStudent(null);
    setDeleteConfirmText('');
    setShowMaintenancePreview(false);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAllModals();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeAllModals]);

  const fetchGeneralAdminIds = useCallback(async () => {
    try {
      const res = await authFetch('/api/admin/general-admin-ids');
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.ids)) {
        setGeneralAdminIds(data.ids);
      }
      if (typeof data.hasAnyGeneralAdmin === 'boolean') {
        setHasAnyGeneralAdmin(data.hasAnyGeneralAdmin);
      }
      if (data.viewerIsGeneralAdmin === true && !currentUserIsGeneralAdmin) {
        onGeneralAdminClaimed?.();
      }
    } catch {
      // Silencioso
    }
  }, [currentUserIsGeneralAdmin, onGeneralAdminClaimed]);

  const [dynamicUnlockModules, setDynamicUnlockModules] = useState<ManagedModulePlaylist[]>([]);

  const loadDynamicUnlockModules = useCallback(async () => {
    try {
      const res = await youtubeCacheService.getModulePlaylists();
      if (Array.isArray(res.modules) && res.modules.length > 0) {
        setDynamicUnlockModules(res.modules);
      }
    } catch {
      // Usar fallback estático
    }
  }, []);

  useEffect(() => {
    fetchFinances();
    fetchLastSync();
    fetchGeneralAdminIds();
    loadDynamicUnlockModules();
  }, [fetchGeneralAdminIds, loadDynamicUnlockModules]);

  useEffect(() => {
    setMaintMode(Boolean(instSettings.maintenance_mode));
    if (instSettings.maintenance_message) {
      setMaintMessage(instSettings.maintenance_message);
    }
    if (instSettings.maintenance_verse) {
      setMaintVerse(instSettings.maintenance_verse);
    }
  }, [instSettings.maintenance_mode, instSettings.maintenance_message, instSettings.maintenance_verse]);

  const handleClaimGeneralAdmin = async () => {
    if (isClaimingGeneralAdmin) return;
    setIsClaimingGeneralAdmin(true);
    setMessage(null);
    try {
      const res = await authFetch('/api/general-admin/claim', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo activar el perfil de Administrador General.');
      }
      await fetchGeneralAdminIds();
      onGeneralAdminClaimed?.();
      setMessage({
        type: 'success',
        text: 'Tu cuenta ha sido activada como Administrador General del Seminario.',
      });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Error al activar Administrador General.',
      });
    } finally {
      setIsClaimingGeneralAdmin(false);
    }
  };

  const handleDeleteStudent = async () => {
    if (!deleteTargetStudent || isDeletingStudent) return;
    setIsDeletingStudent(true);
    setMessage(null);
    try {
      const res = await authFetch(`/api/general-admin/students/${encodeURIComponent(deleteTargetStudent.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo eliminar al estudiante.');
      }
      const deletedName = data.deletedStudentName || deleteTargetStudent.full_name;
      setDeleteTargetStudent(null);
      setDeleteConfirmText('');
      setMessage({
        type: 'success',
        text: `Estudiante "${deletedName}" y sus registros asociados fueron eliminados permanentemente.`,
      });
      onRefreshUsers();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Error al eliminar estudiante.',
      });
    } finally {
      setIsDeletingStudent(false);
    }
  };

  const handleSaveMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingMaintenance) return;
    setIsSavingMaintenance(true);
    setMessage(null);
    try {
      const result = await saveMaintenanceSettings({
        maintenance_mode: maintMode,
        maintenance_message: maintMessage,
        maintenance_verse: maintVerse,
      });
      if (!result.ok) {
        throw new Error(result.error || 'No se pudo guardar el modo de mantención.');
      }
      await loadInstitutionalSettings(true);
      setMessage({
        type: 'success',
        text: maintMode
          ? 'Modo Mantención ACTIVADO. Solo el Administrador General puede ver el sitio mientras esté restringido.'
          : 'Modo Mantención DESACTIVADO. La plataforma volvió a estar disponible para todo el mundo.',
      });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Error al guardar el estado de mantención.',
      });
    } finally {
      setIsSavingMaintenance(false);
    }
  };

  const fetchLastSync = async () => {
    // La caché de YouTube se gestiona en la memoria del servidor
    setLastSyncDate(new Date().toISOString());
  };

  const handleSyncYoutube = async () => {
    if (isSyncingYoutube) return;
    setIsSyncingYoutube(true);
    setSyncResult(null);
    setSyncProgress('Iniciando sincronización de caché...');
    setMessage(null);

    try {
      const { youtubeCacheService } = await import('../services/youtubeCacheService');
      const result = await youtubeCacheService.syncFromYoutube((msg) => {
        setSyncProgress(msg);
      });
      setSyncResult(result);
      setLastSyncDate(new Date().toISOString());
      
      if (result.updated === 0 && result.errors > 0) {
        setMessage({ type: 'error', text: 'Error al sincronizar clases desde YouTube.' });
      } else if (result.errors > 0) {
        setMessage({ type: 'warning', text: 'Sincronización completada con advertencias.' });
      } else {
        setMessage({ type: 'success', text: 'Caché en memoria del servidor actualizada con éxito.' });
      }
    } catch (error: any) {
      console.error(error);
      setMessage({ type: 'error', text: error.message || 'Error al sincronizar YouTube.' });
    } finally {
      setIsSyncingYoutube(false);
      setSyncProgress('');
    }
  };

  const fetchSchemaHealth = useCallback(async () => {
    setIsCheckingSchema(true);
    try {
      const res = await authFetch('/api/admin/schema-health');
      const data = await res.json().catch(() => null);
      if (res.ok && data && Array.isArray(data.checks)) {
        setSchemaHealth(data);
      }
    } catch {
      // Silencioso si no hay conexión
    } finally {
      setIsCheckingSchema(false);
    }
  }, []);

  useEffect(() => {
    if (activeSubTab === 'system' && !schemaHealth && !isCheckingSchema) {
      fetchSchemaHealth();
    }
  }, [activeSubTab, schemaHealth, isCheckingSchema, fetchSchemaHealth]);

  const handleDownloadBackup = async () => {
    if (isDownloadingBackup || !currentUserIsGeneralAdmin) return;
    setIsDownloadingBackup(true);
    setMessage(null);
    try {
      const res = await authFetch('/api/general-admin/backup-export');
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.data) {
        throw new Error(data?.error || 'No se pudo generar el respaldo institucional.');
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStamp = new Date().toISOString().slice(0, 10);
      a.download = `SBL_Respaldo_Institucional_${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setMessage({
        type: 'success',
        text: 'Respaldo institucional JSON descargado correctamente.',
      });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Error al descargar el respaldo institucional.',
      });
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const fetchFinances = async () => {
    try {
      const { data: expData } = await supabase.from('expenses').select('*').order('date', { ascending: false });
      if (expData) setExpenses(expData);

      const { data: histData } = await supabase.from('historical_data').select('*').order('year', { ascending: false });
      if (histData) setHistoricalData(histData);

      const { data: payData } = await supabase.from('payments').select('*').eq('status', 'paid');
      if (payData) {
        setPayments(payData);
        const totalPayments = payData.reduce((acc, curr) => {
          let amount = curr.amount;
          if (!amount) {
            const isMatricula = curr.item_name.toLowerCase().includes('matrícula');
            amount = isMatricula ? instSettings.enrollment_fee_clp : instSettings.monthly_fee_clp;
          }
          return acc + amount;
        }, 0);
        const totalHistorical = histData ? histData.reduce((acc, curr) => acc + curr.total_income, 0) : 0;
        setTotalIncome(totalPayments + totalHistorical);
      }
    } catch (error) {
      console.error("Error al cargar finanzas:", error);
    }
  };

  const exportToExcel = async (data: any[], filename: string) => {
    try {
      await exportJsonToExcel(data, filename, 'Datos');
    } catch (error) {
      console.error("Error al exportar a Excel:", error);
    }
  };

  // Manejo de cambio de estado académico para sugerir billing_end_date
  const handleAcademicStatusChange = (newStatus: 'active' | 'suspended' | 'withdrawn' | 'graduated') => {
    const prevStatus = userForm.academic_status;
    let nextBillingEndDate = userForm.billing_end_date;

    // Si pasa de activo a suspendido o retirado y no tenía fecha de término, sugerir fecha actual
    if (prevStatus === 'active' && (newStatus === 'suspended' || newStatus === 'withdrawn') && !nextBillingEndDate) {
      nextBillingEndDate = new Date().toISOString().split('T')[0];
    }
    // Al reactivar, no borrar a ciegas; si el admin desea borrarlo, lo hace en el campo

    setUserForm(prev => ({
      ...prev,
      academic_status: newStatus,
      billing_end_date: nextBillingEndDate
    }));
  };

  const handleOpenCreateModal = () => {
    setModalError(null);
    setUserForm({
      email: '',
      password: '',
      full_name: '',
      role: 'student',
      is_general_admin: false,
      rut: '',
      phone: '',
      city: '',
      church_name: '',
      pastor_reference: '',
      emergency_contact: '',
      year_level: 4,
      current_module_index: 0,
      student_type: 'regular',
      admission_year: '',
      admission_date: '',
      billing_start_date: '',
      billing_end_date: '',
      current_group_level: 4, // Por defecto 4° Año para nuevos alumnos
      curriculum_round: 1,
      academic_status: 'active',
      curriculum_plan_version: 'PLAN_6_YEARS',
      academic_notes: '',
      unlocked_years: [],
      unlocked_modules: []
    });
    setIsCreatingUser(true);
    setIsEditingUser(null);
  };

  const handlePrefillFromAdmission = (app: AdmissionApplication) => {
    const today = new Date().toISOString().split('T')[0];
    const desiredYear = Number(app.desired_year_level) || 1;
    const churchInfo = [
      app.church_name ? `Iglesia: ${app.church_name}` : null,
      app.city ? `Ciudad: ${app.city}` : null,
      app.pastor_reference ? `Pastor/Ref: ${app.pastor_reference}` : null
    ]
      .filter(Boolean)
      .join(' · ');

    setModalError(null);
    setUserForm({
      email: app.email || '',
      password: '',
      full_name: app.full_name || '',
      role: 'student',
      is_general_admin: false,
      rut: app.rut || '',
      phone: app.phone || '',
      city: app.city || '',
      church_name: app.church_name || '',
      pastor_reference: app.pastor_reference || '',
      emergency_contact: '',
      year_level: desiredYear,
      current_module_index: 0,
      student_type: app.student_type === 'auditor' ? 'auditor' : 'regular',
      admission_year: new Date().getFullYear(),
      admission_date: today,
      billing_start_date: app.student_type === 'auditor' ? '' : today,
      billing_end_date: '',
      current_group_level: desiredYear,
      curriculum_round: 1,
      academic_status: 'active',
      curriculum_plan_version: 'PLAN_6_YEARS',
      academic_notes: churchInfo || 'Ingresado desde Postulación Online',
      unlocked_years: [],
      unlocked_modules: []
    });
    setActiveSubTab('users');
    setIsEditingUser(null);
    setIsCreatingUser(true);
  };

  const startEditing = (user: UserProfile) => {
    setModalError(null);
    setIsEditingUser(user);
    setIsCreatingUser(false);
    const isTargetGeneralAdmin = Boolean(user.is_general_admin) || generalAdminIds.includes(user.id);
    setUserForm({
      email: user.email || '',
      password: '',
      full_name: user.full_name || '',
      role: (user.role as 'student' | 'teacher' | 'admin') || 'student',
      is_general_admin: isTargetGeneralAdmin,
      rut: user.rut || '',
      phone: user.phone || '',
      city: user.city || '',
      church_name: user.church_name || '',
      pastor_reference: user.pastor_reference || '',
      emergency_contact: user.emergency_contact || '',
      year_level: user.year_level || user.current_group_level || 4,
      current_module_index: user.current_module_index || 0,
      student_type: (user.student_type as any) || 'regular',
      admission_year: user.admission_year ?? '',
      admission_date: user.admission_date || '',
      billing_start_date: user.billing_start_date || '',
      billing_end_date: user.billing_end_date || '',
      current_group_level: user.current_group_level || user.year_level || 4,
      curriculum_round: user.curriculum_round || 1,
      academic_status: (user.academic_status as any) || 'active',
      curriculum_plan_version: user.curriculum_plan_version || 'PLAN_6_YEARS',
      academic_notes: user.academic_notes || '',
      unlocked_years: Array.isArray(user.unlocked_years) ? user.unlocked_years : [],
      unlocked_modules: Array.isArray(user.unlocked_modules) ? user.unlocked_modules : []
    });
  };

  useEffect(() => {
    if (initialEditingUser) {
      setActiveSubTab('users');
      const latestUser = allUsers.find(u => u.id === initialEditingUser.id) || initialEditingUser;
      if (latestUser.full_name) {
        setSearchTerm(latestUser.full_name);
      }
      startEditing(latestUser);
      if (onClearInitialEditingUser) {
        onClearInitialEditingUser();
      }
    }
  }, [initialEditingUser, allUsers]);

  const prepareUserPayload = () => {
    const payload: any = {
      email: userForm.email.trim(),
      full_name: userForm.full_name.trim(),
      role: userForm.role,
      rut: userForm.rut.trim() || null,
      phone: userForm.phone.trim() || null,
      city: userForm.city.trim() || null,
      church_name: userForm.church_name.trim() || null,
      pastor_reference: userForm.pastor_reference.trim() || null,
      emergency_contact: userForm.emergency_contact.trim() || null,
      year_level: userForm.role === 'student' ? (Number(userForm.current_group_level) || 4) : (Number(userForm.year_level) || 1),
      current_module_index: Number(userForm.current_module_index) || 0
    };

    if (currentUserIsGeneralAdmin && userForm.role === 'admin') {
      payload.is_general_admin = Boolean(userForm.is_general_admin);
    } else if (userForm.role !== 'admin') {
      payload.is_general_admin = false;
    }

    if (userForm.password.trim()) {
      payload.password = userForm.password;
    }

    if (userForm.role === 'student') {
      const admYear = userForm.admission_year !== '' && userForm.admission_year !== null && userForm.admission_year !== undefined
        ? parseInt(String(userForm.admission_year), 10)
        : null;

      payload.student_type = userForm.student_type || 'regular';
      payload.admission_year = !isNaN(Number(admYear)) && Number(admYear) > 0 ? Number(admYear) : null;
      payload.admission_date = userForm.admission_date.trim() ? userForm.admission_date.trim() : null;
      payload.billing_start_date = userForm.billing_start_date.trim() ? userForm.billing_start_date.trim() : null;
      payload.billing_end_date = userForm.billing_end_date.trim() ? userForm.billing_end_date.trim() : null;
      payload.current_group_level = Number(userForm.current_group_level) || 4;
      payload.curriculum_round = Number(userForm.curriculum_round) || 1;
      payload.academic_status = userForm.academic_status || 'active';
      payload.curriculum_plan_version = userForm.curriculum_plan_version.trim() || 'PLAN_6_YEARS';
      payload.academic_notes = userForm.academic_notes.trim() ? userForm.academic_notes.trim() : null;
      payload.unlocked_years = userForm.unlocked_years;
      payload.unlocked_modules = userForm.unlocked_modules;
    }

    return payload;
  };

  const updateProfileClientWithFallback = async (userId: string, rawPayload: Record<string, any>) => {
    const optionalCols = [
      'updated_at',
      'student_type',
      'admission_year',
      'admission_date',
      'billing_start_date',
      'billing_end_date',
      'current_group_level',
      'curriculum_round',
      'academic_status',
      'curriculum_plan_version',
      'academic_notes',
      'unlocked_years',
      'unlocked_modules',
      'city',
      'church_name',
      'pastor_reference',
      'emergency_contact',
    ];
    const candidate: Record<string, any> = { ...rawPayload };
    delete candidate.password;
    if (!candidate.email) {
      delete candidate.email;
    }
    const stripped: string[] = [];

    for (let attempt = 0; attempt < 15; attempt++) {
      const { error } = await supabase.from('profiles').update(candidate).eq('id', userId);
      if (!error) {
        return { stripped };
      }

      const code = String((error as any).code || '');
      const msg = String(error.message || '');
      const isMissingCol =
        code === 'PGRST204' ||
        code === '42703' ||
        msg.toLowerCase().includes('column') ||
        msg.toLowerCase().includes('schema cache');

      if (!isMissingCol) {
        throw new Error(error.message || 'No se pudo actualizar la ficha en Supabase.');
      }

      const pgrstMatch = msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
      const pgMatch = msg.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+/i);
      const offending = pgrstMatch?.[1] || pgMatch?.[1];
      if (offending && offending in candidate) {
        delete candidate[offending];
        stripped.push(offending);
        continue;
      }

      let removedAny = false;
      for (const col of optionalCols) {
        if (col in candidate) {
          delete candidate[col];
          stripped.push(col);
          removedAny = true;
        }
      }
      if (!removedAny) {
        throw new Error(error.message || 'Incompatibilidad de columnas al actualizar perfil.');
      }
    }

    throw new Error('No se pudo actualizar el perfil por incompatibilidad de esquema.');
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage(null);
    setModalError(null);

    if (userForm.billing_start_date.trim() && userForm.billing_end_date.trim()) {
      if (userForm.billing_end_date.trim() < userForm.billing_start_date.trim()) {
        setIsLoading(false);
        const errMsg = 'La fecha de cese de cobros no puede ser anterior a la fecha de inicio de cobros. Por favor, verifica las fechas.';
        setModalError(errMsg);
        setMessage({ type: 'error', text: errMsg });
        return;
      }
    }

    try {
      const payload = prepareUserPayload();
      const response = await authFetch('/api/admin/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.error || `Error al crear usuario (código ${response.status}).`);
      }

      setMessage({
        type: result.schemaWarning ? 'warning' : 'success',
        text: result.schemaWarning || 'Usuario creado exitosamente con sus parámetros académicos.'
      });
      setModalError(null);
      setIsCreatingUser(false);
      onRefreshUsers();
    } catch (error: any) {
      const errMsg = error.message || 'Error inesperado al crear usuario.';
      setModalError(errMsg);
      setMessage({ type: 'error', text: errMsg });
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditingUser) return;
    setIsLoading(true);
    setMessage(null);
    setModalError(null);

    if (userForm.billing_start_date.trim() && userForm.billing_end_date.trim()) {
      if (userForm.billing_end_date.trim() < userForm.billing_start_date.trim()) {
        setIsLoading(false);
        const errMsg = 'La fecha de cese de cobros no puede ser anterior a la fecha de inicio de cobros. Por favor, verifica las fechas.';
        setModalError(errMsg);
        setMessage({ type: 'error', text: errMsg });
        return;
      }
    }

    try {
      const payload = prepareUserPayload();
      let serverSchemaWarning: string | undefined;

      try {
        const response = await authFetch(`/api/admin/update-user/${encodeURIComponent(isEditingUser.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) {
          const rawErr = String(result.error || `Error al actualizar usuario (${response.status})`);
          const isConfigOrServerIssue =
            response.status >= 500 ||
            rawErr.includes('SUPABASE_SERVICE_ROLE_KEY') ||
            rawErr.includes('No se pudo verificar la autenticación');

          if (isConfigOrServerIssue && !userForm.password.trim()) {
            const { stripped } = await updateProfileClientWithFallback(isEditingUser.id, payload);
            if (stripped.length > 0) {
              serverSchemaWarning = 'Ficha actualizada. Algunos campos avanzados quedarán activos tras ejecutar las migraciones en Supabase.';
            }
          } else {
            throw new Error(rawErr);
          }
        } else if (result.schemaWarning) {
          serverSchemaWarning = result.schemaWarning;
        }
      } catch (serverErr: any) {
        if (!userForm.password.trim() && (serverErr?.name === 'TypeError' || String(serverErr?.message || '').includes('Failed to fetch'))) {
          const { stripped } = await updateProfileClientWithFallback(isEditingUser.id, payload);
          if (stripped.length > 0) {
            serverSchemaWarning = 'Ficha actualizada. Algunos campos avanzados quedarán activos tras ejecutar las migraciones en Supabase.';
          }
        } else {
          throw serverErr;
        }
      }

      setMessage({
        type: serverSchemaWarning ? 'warning' : 'success',
        text: serverSchemaWarning || 'Usuario y ficha de trayectoria actualizados exitosamente.'
      });
      setModalError(null);
      setIsEditingUser(null);
      onRefreshUsers();
    } catch (error: any) {
      const errMsg = error.message || 'Error al guardar cambios del usuario.';
      setModalError(errMsg);
      setMessage({ type: 'error', text: errMsg });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const response = await authFetch('/api/admin/finances/income', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: incomeForm.user_id || null,
          item_name: incomeForm.description,
          amount: incomeForm.amount,
          category: incomeForm.category,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Error al registrar ingreso.');
      }

      setMessage({
        type: result.schemaWarning ? 'info' : 'success',
        text: result.schemaWarning || 'Ingreso registrado correctamente.',
      });

      setIsAddingIncome(false);
      setIncomeForm({ description: '', amount: 0, user_id: '', category: 'Mensualidad', date: new Date().toISOString().split('T')[0] });
      fetchFinances();
    } catch (error: any) {
      setMessage({ type: 'error', text: error?.message || 'Error al registrar ingreso.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const response = await authFetch('/api/admin/finances/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: expenseForm.description,
          amount: expenseForm.amount,
          category: expenseForm.category,
          date: expenseForm.date,
          year: expenseForm.year,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Error al registrar gasto.');
      }

      setMessage({
        type: result.schemaWarning ? 'info' : 'success',
        text: result.schemaWarning || 'Gasto registrado correctamente.',
      });

      setIsAddingExpense(false);
      fetchFinances();
    } catch (error: any) {
      setMessage({ type: 'error', text: error?.message || 'Error al registrar gasto.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const response = await authFetch('/api/admin/finances/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(historyForm),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Error al guardar registro histórico.');
      }
      setMessage({ type: 'success', text: 'Registro histórico guardado correctamente.' });
      setIsAddingHistory(false);
      fetchFinances();
    } catch (error: any) {
      setMessage({ type: 'error', text: error?.message || 'Error al guardar registro histórico.' });
    } finally {
      setIsLoading(false);
    }
  };

  // Años de ingreso únicos registrados para el selector de filtro
  const registeredAdmissionYears = useMemo(() => {
    const years = allUsers
      .map(u => u.admission_year)
      .filter((y): y is number => typeof y === 'number' && !isNaN(y));
    return Array.from(new Set(years)).sort((a, b) => b - a);
  }, [allUsers]);

  // Filtrado y ordenamiento de usuarios
  const filteredUsers = useMemo(() => {
    return allUsers
      .filter(u => {
        const matchesSearch = u.full_name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                             u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                             (u.rut && u.rut.toLowerCase().includes(searchTerm.toLowerCase()));
        
        const matchesRole = userFilter === 'all' || u.role === userFilter;

        // Filtro año de ingreso
        let matchesAdmissionYear = true;
        if (filterAdmissionYear !== 'all') {
          if (filterAdmissionYear === 'uncompleted') {
            matchesAdmissionYear = u.admission_year === null || u.admission_year === undefined;
          } else {
            matchesAdmissionYear = u.admission_year?.toString() === filterAdmissionYear;
          }
        }

        // Filtro grupo actual (1 a 6)
        let matchesGroup = true;
        if (filterGroupLevel !== 'all') {
          const grp = u.current_group_level || u.year_level || 4;
          matchesGroup = grp.toString() === filterGroupLevel;
        }

        // Filtro estado académico
        let matchesStatus = true;
        if (filterAcademicStatus !== 'all') {
          const st = u.academic_status || 'active';
          matchesStatus = st === filterAcademicStatus;
        }

        // Filtro modalidad (Regular vs Oyente)
        let matchesStudentType = true;
        if (filterStudentType !== 'all') {
          const type = u.student_type || 'regular';
          matchesStudentType = type === filterStudentType;
        }

        // Filtro ronda curricular
        let matchesRound = true;
        if (filterCurriculumRound !== 'all') {
          const rd = u.curriculum_round || 1;
          matchesRound = rd.toString() === filterCurriculumRound;
        }

        // Filtro materias previas pendientes (Grupo > 1 y Ronda 1)
        let matchesPendingEarlier = true;
        if (filterPendingEarlier) {
          const grp = u.current_group_level || u.year_level || 4;
          const rd = u.curriculum_round || 1;
          matchesPendingEarlier = u.role === 'student' && grp > 1 && rd === 1;
        }

        return matchesSearch && matchesRole && matchesAdmissionYear && matchesGroup && matchesStatus && matchesStudentType && matchesRound && matchesPendingEarlier;
      })
      .sort((a, b) => {
        if (sortBy === 'name') {
          return a.full_name.localeCompare(b.full_name);
        } else if (sortBy === 'admission_year') {
          const aYear = a.admission_year || 0;
          const bYear = b.admission_year || 0;
          return bYear - aYear;
        } else {
          const aGroup = a.current_group_level || a.year_level || 0;
          const bGroup = b.current_group_level || b.year_level || 0;
          return aGroup - bGroup;
        }
      });
  }, [allUsers, searchTerm, userFilter, filterAdmissionYear, filterGroupLevel, filterAcademicStatus, filterStudentType, filterCurriculumRound, filterPendingEarlier, sortBy]);

  const totalExpenses = expenses.reduce((acc, curr) => acc + curr.amount, 0);
  const balance = totalIncome - totalExpenses;

  const allMovements = [
    ...expenses.map(e => {
      const yearMatch = e.description.match(/\b(20\d{2})\b/);
      const year = yearMatch ? parseInt(yearMatch[1], 10) : new Date(e.date).getFullYear();
      return { ...e, type: 'expense', year };
    }),
    ...payments.map(p => {
      const user = allUsers.find(u => u.id === p.user_id);
      const userName = user ? user.full_name : 'Usuario Desconocido';
      
      let description = p.item_name;
      const isMatricula = description.toLowerCase().includes('matrícula');
      
      let category = p.category;
      if (!category) {
        category = isMatricula ? 'Matrícula' : 'Mensualidad';
      }
      
      let amount = p.amount;
      if (!amount) {
        amount = isMatricula ? instSettings.enrollment_fee_clp : instSettings.monthly_fee_clp;
      }
      
      if (!description.includes(userName)) {
        if (!description.toLowerCase().includes('matrícula') && !description.toLowerCase().includes('mensualidad')) {
          description = `Mensualidad ${description}`;
        }
        if (!description.includes('-')) {
          description = `${description} - ${userName}`;
        }
      }

      const yearMatch = description.match(/\b(20\d{2})\b/);
      const year = yearMatch ? parseInt(yearMatch[1], 10) : new Date(p.updated_at).getFullYear();

      return { 
        id: p.id, 
        date: p.updated_at, 
        description: description, 
        category: category, 
        amount: amount, 
        type: 'income',
        year: year
      };
    })
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const availableYears = Array.from(new Set(allMovements.map(m => m.year))).sort((a, b) => b - a);

  const combinedMovements = allMovements.filter(mov => {
     const categoryMatch = financeCategoryFilter === 'all' ||
                           (financeCategoryFilter === 'expense' && mov.type === 'expense') ||
                           (financeCategoryFilter === 'income' && mov.type === 'income') ||
                           mov.category === financeCategoryFilter;
     const yearMatch = financeYearFilter === 'all' || mov.year.toString() === financeYearFilter;
     return categoryMatch && yearMatch;
   });

  const filteredIncome = combinedMovements
    .filter(m => m.type === 'income')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const filteredExpenses = combinedMovements
    .filter(m => m.type === 'expense')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const filteredBalance = filteredIncome - filteredExpenses;

  return (
    <div className="space-y-8 animate-fade-in pb-20">
      {/* Header de Administración */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
              {adminHeaderCopy?.eyebrow || 'Gestión y Autoadministración'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl sm:text-3xl font-black sbl-section-heading tracking-tight flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </span>
                {adminHeaderCopy?.title || 'Panel Administrativo General'}
              </h2>
              {currentUserRole === 'admin' && currentUserIsGeneralAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('maintenance')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 border transition-all cursor-pointer sbl-focus-ring shrink-0 ${
                    instSettings.maintenance_mode
                      ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                      : 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/35 hover:bg-rose-500/20'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5 shrink-0" />
                  <span>{instSettings.maintenance_mode ? 'Mantención Activa' : 'Mantención Web'}</span>
                </button>
              )}
            </div>
            <p className="text-slate-600 dark:text-slate-300 font-medium text-sm">
              {adminHeaderCopy?.subtitle || 'Control integral de textos web, alumnos, trayectorias curriculares, finanzas y sistema.'}
            </p>
          </div>
        </div>

        {/* Subpestañas: fila completa con ajuste automático en PC (sin desbordes) y scroll suave en móvil */}
        <div className="relative w-full min-w-0">
          <div className="sbl-glass-subtle p-1.5 rounded-2xl flex flex-nowrap md:flex-wrap items-center overflow-x-auto md:overflow-visible scroll-smooth scrollbar-hide w-full gap-1.5 shadow-sm touch-pan-x overscroll-x-contain">
            {currentUserRole === 'admin' && (
              <button
                type="button"
                onClick={(e) => {
                  setActiveSubTab('cms');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                  activeSubTab === 'cms'
                    ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" /> AUTOADMINISTRACIÓN WEB
              </button>
            )}
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('users');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'users' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" /> ALUMNOS Y TRAYECTORIA
            </button>
            {currentUserRole === 'admin' && currentUserIsGeneralAdmin && (
              <button
                type="button"
                onClick={(e) => {
                  setActiveSubTab('maintenance');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                  activeSubTab === 'maintenance'
                    ? 'bg-rose-600 text-white shadow-md'
                    : instSettings.maintenance_mode
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35'
                      : 'text-rose-700 dark:text-rose-300 hover:bg-rose-500/10'
                }`}
              >
                <Wrench className="w-4 h-4 shrink-0" /> MANTENCIÓN WEB
              </button>
            )}
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('admissions');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'admissions' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <Inbox className="w-4 h-4 shrink-0" /> POSTULANTES
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('validations');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'validations' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <Award className="w-4 h-4 shrink-0" /> CONVALIDACIONES
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('analytics');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'analytics' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" /> ESTADÍSTICAS
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('reports');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'reports' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" /> INFORMES
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('playlists');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'playlists' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <Youtube className="w-4 h-4 shrink-0" /> PLAYLISTS
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('finances');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'finances' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <Wallet className="w-4 h-4 shrink-0" /> FINANZAS
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('scholarships');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'scholarships' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <BadgePercent className="w-4 h-4 shrink-0" /> BECAS Y CONVENIOS
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('rotation');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'rotation' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <CalendarRange className="w-4 h-4 shrink-0" /> ROTACIÓN ANUAL
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('history');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'history' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <History className="w-4 h-4 shrink-0" /> HISTÓRICO
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('settings');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'settings' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <Sliders className="w-4 h-4 shrink-0" /> PARÁMETROS
            </button>
            <button 
              type="button"
              onClick={(e) => {
                setActiveSubTab('system');
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                activeSubTab === 'system' 
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md' 
                  : 'text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              <RotateCcw className="w-4 h-4 shrink-0" /> SISTEMA
            </button>
            {currentUserRole === 'admin' && currentUserIsGeneralAdmin && (
              <button
                type="button"
                onClick={(e) => {
                  setActiveSubTab('audit');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                  activeSubTab === 'audit'
                    ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-md'
                    : 'text-amber-800 dark:text-[#fad02c] hover:bg-amber-500/10'
                }`}
              >
                <ShieldAlert className="w-4 h-4 shrink-0" /> AUDITORÍA
              </button>
            )}
          </div>
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[#eaf2f8]/90 dark:from-[#040c18]/90 to-transparent md:hidden rounded-r-2xl" />
        </div>
      </div>

      {currentUserRole === 'admin' && !currentUserIsGeneralAdmin && !hasAnyGeneralAdmin && (
        <div className="sbl-panel rounded-2xl p-4 sm:p-5 border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-800 dark:text-[#fad02c] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-amber-900 dark:text-[#fad02c]">
                Activación de Administrador General Disponible
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-200 font-medium mt-0.5">
                Aún no hay un Administrador General designado. Puedes asumir este perfil para habilitar la eliminación permanente de alumnos y el modo Mantención Web.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isClaimingGeneralAdmin}
            onClick={handleClaimGeneralAdmin}
            className="px-4 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 sbl-focus-ring"
          >
            {isClaimingGeneralAdmin ? 'Activando...' : 'Activar Administrador General'}
          </button>
        </div>
      )}

      {message && (
        <div 
          role="alert"
          aria-live="polite"
          className={`p-4 rounded-2xl text-sm font-bold flex items-center justify-between gap-3 animate-shake border ${
            message.type === 'success' 
              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30' 
              : message.type === 'warning' || message.type === 'info'
                ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30'
                : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {message.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
            <span>{message.text}</span>
          </div>
          <button type="button" onClick={() => setMessage(null)} className="p-1 hover:opacity-75 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SECCIÓN AUTOADMINISTRABLE CMS */}
      {activeSubTab === 'cms' && currentUserRole === 'admin' && (
        <AdminCmsPanel
          onQuickNavigateSubTab={(tab) => setActiveSubTab(tab)}
          totalUsersCount={allUsers.length}
          currentUserRole={currentUserRole}
          currentUserIsGeneralAdmin={currentUserIsGeneralAdmin}
          onNotify={(msg) => setMessage(msg)}
        />
      )}

      {/* SECCIÓN DE ALUMNOS */}
      {activeSubTab === 'users' && (
        <div className="space-y-6">
          {/* Barra de Filtros y Acciones */}
          <div className="sbl-panel rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row gap-3 sm:gap-4 items-stretch lg:items-center justify-between">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 w-4 h-4" />
                <input 
                  type="text" 
                  placeholder="Buscar por nombre, email o RUT..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400 sbl-focus-ring"
                />
              </div>
              
              <div className="flex flex-wrap items-center gap-2.5">
                <select 
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value as any)}
                  aria-label="Filtrar por rol"
                  className="sbl-input-glass rounded-xl px-4 py-3 font-bold text-xs outline-none cursor-pointer sbl-focus-ring"
                >
                  <option value="all">Todos los Roles</option>
                  <option value="student">Solo Estudiantes</option>
                  <option value="teacher">Solo Profesores</option>
                  <option value="admin">Solo Administradores</option>
                </select>

                <select 
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  aria-label="Ordenar listado"
                  className="sbl-input-glass rounded-xl px-4 py-3 font-bold text-xs outline-none cursor-pointer sbl-focus-ring"
                >
                  <option value="name">Ordenar por Nombre</option>
                  <option value="level">Ordenar por Grupo Actual</option>
                  <option value="admission_year">Ordenar por Año Ingreso</option>
                </select>

                <button 
                  type="button"
                  onClick={() => exportToExcel(filteredUsers, 'Listado_Usuarios_SBL')}
                  className="sbl-card-inner text-slate-700 dark:text-slate-200 px-4 py-3 rounded-xl font-bold text-xs hover:border-cyan-500/40 transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                >
                  <FileDown className="w-4 h-4 shrink-0" /> 
                  <span>EXPORTAR EXCEL</span>
                </button>
                {currentUserRole === 'admin' && (
                  <button
                    type="button"
                    onClick={() => setIsBulkPromotionOpen(true)}
                    className="bg-violet-600 hover:bg-violet-700 text-white px-4 py-3 rounded-xl font-black text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
                  >
                    <GraduationCap className="w-4 h-4 shrink-0" />
                    <span>PROMOCIÓN DE AÑO</span>
                  </button>
                )}
                <button 
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] px-5 py-3 rounded-xl font-black text-xs shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                >
                  <UserPlus className="w-4 h-4 shrink-0" /> 
                  <span>NUEVO USUARIO</span>
                </button>
              </div>
            </div>

            {/* Filtros Específicos de Trayectoria Académica (Alumnos) */}
            <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              <div>
                <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 block mb-1">Año de Ingreso</label>
                <select
                  value={filterAdmissionYear}
                  onChange={(e) => setFilterAdmissionYear(e.target.value)}
                  className="w-full sbl-input-glass rounded-xl px-3 py-2 font-bold text-xs outline-none sbl-focus-ring sbl-tabular cursor-pointer"
                >
                  <option value="all">Ingreso (Todos)</option>
                  <option value="uncompleted">Sin Registrar / Por completar</option>
                  {registeredAdmissionYears.map(y => (
                    <option key={y} value={y.toString()}>{y}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 block mb-1">Grupo Actual (Año)</label>
                <select
                  value={filterGroupLevel}
                  onChange={(e) => setFilterGroupLevel(e.target.value)}
                  className="w-full sbl-input-glass rounded-xl px-3 py-2 font-bold text-xs outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value="all">Grupo (Todos)</option>
                  <option value="1">1° Año</option>
                  <option value="2">2° Año</option>
                  <option value="3">3° Año</option>
                  <option value="4">4° Año (Actual)</option>
                  <option value="5">5° Año</option>
                  <option value="6">6° Año</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 block mb-1">Modalidad Alumno</label>
                <select
                  value={filterStudentType}
                  onChange={(e) => setFilterStudentType(e.target.value)}
                  className="w-full sbl-input-glass rounded-xl px-3 py-2 font-bold text-xs outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value="all">Modalidad (Todas)</option>
                  <option value="regular">Regular (Arancel y Certificados)</option>
                  <option value="auditor">Oyente / Libre (Exento)</option>
                  <option value="graduate">Graduado (6° Año · Exento)</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 block mb-1">Estado Académico</label>
                <select
                  value={filterAcademicStatus}
                  onChange={(e) => setFilterAcademicStatus(e.target.value)}
                  className="w-full sbl-input-glass rounded-xl px-3 py-2 font-bold text-xs outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value="all">Estado (Todos)</option>
                  <option value="active">Activo</option>
                  <option value="suspended">Suspendido</option>
                  <option value="withdrawn">Retirado</option>
                  <option value="graduated">Graduado</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 block mb-1">Ronda Curricular</label>
                <select
                  value={filterCurriculumRound}
                  onChange={(e) => setFilterCurriculumRound(e.target.value)}
                  className="w-full sbl-input-glass rounded-xl px-3 py-2 font-bold text-xs outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value="all">Ronda (Todas)</option>
                  <option value="1">1ª Vuelta</option>
                  <option value="2">2ª Vuelta</option>
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setFilterPendingEarlier(!filterPendingEarlier)}
                  className={`w-full py-2.5 px-3 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer sbl-focus-ring ${
                    filterPendingEarlier 
                      ? 'bg-amber-500 text-white border-amber-600 shadow-xs' 
                      : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:border-amber-500/40'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{filterPendingEarlier ? 'Pendientes 2ª V.' : 'Materias pendientes'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Tabla de Usuarios */}
          <div className="sbl-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10">
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">Alumno / Usuario</th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">Contacto</th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">Trayectoria</th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">Modalidad / Estado</th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                  {filteredUsers.map((user) => {
                    const groupLevel = user.current_group_level || user.year_level || 4;
                    const isRound1 = (user.curriculum_round || 1) === 1;
                    const hasPendingPrior = user.role === 'student' && isRound1 && groupLevel > 1;
                    const isAuditor = user.student_type === 'auditor';
                    const isGraduate = user.student_type === 'graduate';

                    return (
                      <tr key={user.id} className="hover:bg-cyan-500/5 dark:hover:bg-white/5 transition-colors group">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3.5">
                            <div className="w-9 h-9 bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] rounded-xl flex items-center justify-center font-black text-xs shrink-0 shadow-2xs">
                              {user.full_name.charAt(0)}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="font-black text-sm text-slate-900 dark:text-white">{user.full_name}</p>
                                {isAuditor && (
                                  <span className="px-2 py-0.5 rounded-md text-[9px] font-black tracking-wide bg-cyan-500/15 text-sky-800 dark:text-cyan-300 border border-cyan-500/30">
                                    OYENTE
                                  </span>
                                )}
                                {isGraduate && (
                                  <span className="px-2 py-0.5 rounded-md text-[9px] font-black tracking-wide bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-500/30">
                                    GRADUADO
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1 sbl-tabular">
                                <Fingerprint className="w-3 h-3" /> {user.rut || 'Sin RUT'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="space-y-1">
                            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                              <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> {user.email}
                            </p>
                            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 sbl-tabular">
                              <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> {user.phone || 'Sin teléfono'}
                            </p>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {user.role === 'student' ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="sbl-glass-subtle text-slate-900 dark:text-slate-100 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider sbl-tabular">
                                  {groupLevel}° AÑO
                                </span>
                                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                  {user.curriculum_round === 2 ? '2ª Vuelta' : '1ª Vuelta'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                                <span>Ingreso: <strong className="text-slate-900 dark:text-white sbl-tabular">{user.admission_year ? user.admission_year : 'Por completar'}</strong></span>
                                {hasPendingPrior && (
                                  <span className="px-1.5 py-0.5 rounded-md text-[9px] font-black bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                    Pendiente 2ª V.
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Planta Docente</span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider inline-block ${
                                user.role === 'admin'
                                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                                  : user.role === 'teacher' 
                                    ? 'bg-violet-500/12 text-violet-800 dark:text-violet-300 border border-violet-500/25' 
                                    : isAuditor
                                      ? 'bg-cyan-500/12 text-sky-800 dark:text-cyan-300 border border-cyan-500/25'
                                      : isGraduate
                                        ? 'bg-violet-500/12 text-violet-800 dark:text-violet-300 border border-violet-500/25'
                                        : 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25'
                              }`}>
                                {user.role === 'admin' ? 'ADMINISTRADOR' : user.role === 'teacher' ? 'PROFESOR' : isAuditor ? 'OYENTE' : isGraduate ? 'GRADUADO' : 'REGULAR'}
                              </span>
                              {user.role === 'admin' && (Boolean(user.is_general_admin) || generalAdminIds.includes(user.id)) && (
                                <span className="px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/35">
                                  ADMIN GENERAL
                                </span>
                              )}
                            </div>
                            {user.role === 'student' && (
                              <p className={`text-[10px] font-black uppercase ${
                                user.academic_status === 'suspended' ? 'text-amber-700 dark:text-amber-400' :
                                user.academic_status === 'withdrawn' ? 'text-rose-700 dark:text-rose-400' :
                                user.academic_status === 'graduated' ? 'text-violet-700 dark:text-violet-400' :
                                'text-emerald-700 dark:text-emerald-400'
                              }`}>
                                {user.academic_status === 'suspended' ? 'Suspendido' :
                                 user.academic_status === 'withdrawn' ? 'Retirado' :
                                 user.academic_status === 'graduated' ? 'Graduado' : 'Activo'}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button 
                              type="button"
                              onClick={() => startEditing(user)}
                              aria-label={`Editar información de ${user.full_name}`}
                              className="p-2 text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-[#fad02c] hover:bg-cyan-500/10 rounded-xl transition-all cursor-pointer sbl-focus-ring"
                              title="Editar usuario"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {currentUserRole === 'admin' && currentUserIsGeneralAdmin && user.role === 'student' && user.id !== currentUserId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteConfirmText('');
                                  setDeleteTargetStudent(user);
                                }}
                                aria-label={`Eliminar estudiante ${user.full_name}`}
                                className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 rounded-xl transition-all cursor-pointer sbl-focus-ring"
                                title="Eliminar alumno permanentemente (Administrador General)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-16 text-center text-slate-600 dark:text-slate-400 font-bold">
                        <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
                        <p>No se encontraron usuarios con los criterios seleccionados.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECCIÓN DE FINANZAS */}
      {activeSubTab === 'finances' && (
        <div className="space-y-8">
          {/* Resumen Financiero */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="sbl-panel p-6 sm:p-8 relative overflow-hidden">
              <div className="flex items-center gap-3.5 mb-4">
                <div className="w-11 h-11 bg-emerald-500/12 dark:bg-emerald-400/20 border border-emerald-500/20 rounded-2xl flex items-center justify-center text-emerald-700 dark:text-emerald-400 shadow-2xs">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Ingresos Totales</p>
              </div>
              <p className="text-3xl sm:text-4xl font-black text-emerald-700 dark:text-emerald-400 tracking-tight sbl-tabular">${filteredIncome.toLocaleString()}</p>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-2">Recaudación por mensualidades y matrículas</p>
            </div>

            <div className="sbl-panel p-6 sm:p-8 relative overflow-hidden">
              <div className="flex items-center gap-3.5 mb-4">
                <div className="w-11 h-11 bg-rose-500/12 dark:bg-rose-400/20 border border-rose-500/20 rounded-2xl flex items-center justify-center text-rose-700 dark:text-rose-400 shadow-2xs">
                  <TrendingDown className="w-5 h-5" />
                </div>
                <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Egresos Totales</p>
              </div>
              <p className="text-3xl sm:text-4xl font-black text-rose-700 dark:text-rose-400 tracking-tight sbl-tabular">${filteredExpenses.toLocaleString()}</p>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-2">Gastos operativos y plataformas registradas</p>
            </div>

            <div className="sbl-hero-card p-6 sm:p-8 text-white relative overflow-hidden">
              <div className="flex items-center gap-3.5 mb-4">
                <div className="w-11 h-11 bg-white/10 rounded-2xl flex items-center justify-center text-[#fad02c] shadow-2xs">
                  <DollarSign className="w-5 h-5" />
                </div>
                <p className="text-[10px] font-black text-cyan-200/80 uppercase tracking-widest">Balance Neto</p>
              </div>
              <p className="text-3xl sm:text-4xl font-black text-white tracking-tight sbl-tabular">${filteredBalance.toLocaleString()}</p>
              <p className="text-xs font-medium text-slate-300 mt-2">Saldo disponible consolidado</p>
            </div>
          </div>

          {/* Barra de Movimientos */}
          <div className="sbl-panel rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-wider shrink-0 flex items-center gap-2.5">
              <Wallet className="w-5 h-5 text-sky-700 dark:text-cyan-300" />
              Registro de Movimientos
            </h3>
            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              <button 
                type="button"
                onClick={() => exportToExcel(combinedMovements, 'Movimientos_Financieros')}
                className="sbl-card-inner text-slate-700 dark:text-slate-200 px-4 py-2.5 rounded-xl font-bold text-xs hover:border-cyan-500/40 transition-all flex items-center gap-2 cursor-pointer sbl-focus-ring"
              >
                <FileDown className="w-4 h-4 shrink-0" /> EXPORTAR EXCEL
              </button>
              <button 
                type="button"
                onClick={() => setIsAddingIncome(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-black text-xs shadow-sm flex items-center gap-2 transition-all cursor-pointer sbl-focus-ring"
              >
                <Plus className="w-4 h-4 shrink-0" /> REGISTRAR INGRESO
              </button>
              <button 
                type="button"
                onClick={() => setIsAddingExpense(true)}
                className="bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] px-4 py-2.5 rounded-xl font-black text-xs shadow-sm flex items-center gap-2 transition-all cursor-pointer sbl-focus-ring"
              >
                <Plus className="w-4 h-4 shrink-0" /> REGISTRAR GASTO
              </button>
            </div>
          </div>

          {/* Tabla de Movimientos */}
          <div className="sbl-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10">
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">Fecha</th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">
                      <select 
                        value={financeYearFilter}
                        onChange={(e) => setFinanceYearFilter(e.target.value)}
                        aria-label="Filtrar movimientos por año"
                        className="bg-transparent outline-none cursor-pointer hover:text-slate-900 dark:hover:text-white font-black transition-colors"
                      >
                        <option value="all">AÑO (TODOS)</option>
                        {availableYears.map(year => (
                          <option key={year} value={year.toString()}>{year}</option>
                        ))}
                      </select>
                    </th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">Descripción</th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">
                      <select 
                        value={financeCategoryFilter}
                        onChange={(e) => setFinanceCategoryFilter(e.target.value)}
                        aria-label="Filtrar movimientos por categoría"
                        className="bg-transparent outline-none cursor-pointer hover:text-slate-900 dark:hover:text-white font-black transition-colors"
                      >
                        <option value="all">CATEGORÍA (TODAS)</option>
                        <option value="income">SOLO INGRESOS</option>
                        <option value="expense">SOLO EGRESOS</option>
                        <option value="Matrícula">MATRÍCULAS</option>
                        <option value="Mensualidad">MENSUALIDADES</option>
                      </select>
                    </th>
                    <th scope="col" className="px-6 py-4 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest text-right whitespace-nowrap">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                  {combinedMovements.map((mov) => (
                    <tr key={mov.id} className="hover:bg-cyan-500/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap sbl-tabular">
                        {new Date(mov.date).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 whitespace-nowrap sbl-tabular">
                        {mov.year}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <p className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-tight">{mov.description}</p>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                          mov.type === 'income' 
                            ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25' 
                            : 'bg-cyan-500/12 text-sky-800 dark:text-cyan-300 border border-cyan-500/25'
                        }`}>
                          {mov.category}
                        </span>
                      </td>
                      <td className={`px-6 py-4 text-right font-black whitespace-nowrap text-sm sbl-tabular ${
                        mov.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}>
                        {mov.type === 'income' ? '+' : '-'}${mov.amount.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {combinedMovements.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-20 text-center text-slate-600 dark:text-slate-400 font-bold italic">
                        No hay movimientos registrados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECCIÓN DE HISTÓRICO */}
      {activeSubTab === 'history' && (
        <div className="space-y-8">
          <div className="sbl-panel rounded-3xl p-4 sm:p-5 flex justify-between items-center">
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2.5">
              <History className="w-5 h-5 text-sky-700 dark:text-cyan-300" />
              Resúmenes de Años Anteriores
            </h3>
            <button 
              type="button"
              onClick={() => setIsAddingHistory(true)}
              className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] px-5 py-2.5 rounded-xl font-black text-xs shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-all flex items-center gap-2 cursor-pointer sbl-focus-ring"
            >
              <Plus className="w-4 h-4" /> AÑADIR REGISTRO
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {historicalData.map((hist) => (
              <div key={hist.id} className="sbl-panel p-6 sm:p-8">
                <div className="flex justify-between items-center mb-6">
                  <h4 className="text-2xl font-black text-slate-900 dark:text-white sbl-tabular">Año {hist.year}</h4>
                  <div className="bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider">
                    CERRADO
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 mb-6">
                  <div className="sbl-card-inner p-4 rounded-2xl">
                    <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest mb-1">Ingresos</p>
                    <p className="text-xl font-black text-emerald-700 dark:text-emerald-400 sbl-tabular">${hist.total_income.toLocaleString()}</p>
                  </div>
                  <div className="sbl-card-inner p-4 rounded-2xl">
                    <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest mb-1">Egresos</p>
                    <p className="text-xl font-black text-rose-700 dark:text-rose-400 sbl-tabular">${hist.total_expenses.toLocaleString()}</p>
                  </div>
                </div>
                {hist.summary && (
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed italic border-t border-slate-200/70 dark:border-white/10 pt-4">
                    "{hist.summary}"
                  </p>
                )}
              </div>
            ))}
            {historicalData.length === 0 && (
              <div className="md:col-span-2 sbl-glass-subtle border border-dashed border-slate-300/80 dark:border-white/15 rounded-3xl p-16 text-center">
                <History className="w-12 h-12 text-slate-400 dark:text-slate-500 mx-auto mb-3" />
                <p className="text-slate-600 dark:text-slate-400 font-bold">No hay registros históricos consolidados.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECCIÓN DE POSTULANTES / ADMISIÓN ONLINE */}
      {activeSubTab === 'admissions' && (
        <AdmissionsInbox
          onRefreshUsers={onRefreshUsers}
          onPrefillNewUser={handlePrefillFromAdmission}
        />
      )}

      {/* SECCIÓN DE CONVALIDACIONES DE RAMOS */}
      {activeSubTab === 'validations' && (
        <AdminValidationsManager allUsers={allUsers} />
      )}

      {/* SECCIÓN DE BECAS, DESCUENTOS FAMILIARES Y CONVENIOS */}
      {activeSubTab === 'scholarships' && (
        <AdminScholarshipsManager allUsers={allUsers} />
      )}

      {/* SECCIÓN DE CRONOGRAMA DE ROTACIÓN ANUAL */}
      {activeSubTab === 'rotation' && (
        <AnnualRotationSchedule editable />
      )}

      {/* SECCIÓN DE ESTADÍSTICAS INTEGRALES */}
      {activeSubTab === 'analytics' && (
        <AdminAnalytics allUsers={allUsers} />
      )}

      {/* SECCIÓN DE INFORMES ACADÉMICOS POR ALUMNO */}
      {activeSubTab === 'reports' && (
        <AdminStudentReports allUsers={allUsers} />
      )}

      {/* SECCIÓN DE LISTAS DE REPRODUCCIÓN YOUTUBE */}
      {activeSubTab === 'playlists' && (
        <AdminPlaylistsManager
          onPlaylistsUpdated={() => {
            loadDynamicUnlockModules();
            onPlaylistsUpdated?.();
          }}
        />
      )}

      {/* SECCIÓN DE PARÁMETROS INSTITUCIONALES */}
      {activeSubTab === 'settings' && (
        <AdminInstitutionalSettings currentUserRole={currentUserRole} />
      )}

      {/* SECCIÓN DE SISTEMA Y SINCRONIZACIÓN */}
      {activeSubTab === 'system' && (
        <div className="space-y-8">
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 relative overflow-hidden">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 bg-rose-500/12 dark:bg-rose-500/20 border border-rose-500/25 rounded-2xl flex items-center justify-center text-rose-600 dark:text-rose-400 shadow-2xs">
                <i className="fa-brands fa-youtube text-xl"></i>
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  Sincronización de YouTube
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 font-medium">
                  Actualiza la caché en memoria del servidor leyendo los metadatos desde las playlists de YouTube del Seminario.
                </p>
              </div>
            </div>

            <div className="sbl-card-inner rounded-2xl p-4 sm:p-6 mb-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest mb-1">Última Sincronización</p>
                <p className="font-bold text-slate-900 dark:text-slate-200 sbl-tabular">
                  {lastSyncDate ? new Date(lastSyncDate).toLocaleString('es-CL') : 'Nunca'}
                </p>
              </div>
              
              <button
                type="button"
                onClick={handleSyncYoutube}
                disabled={isSyncingYoutube}
                className="w-full sm:w-auto px-6 py-3 rounded-xl font-black text-xs uppercase shadow-md transition-all flex items-center justify-center gap-2.5 sbl-focus-ring disabled:opacity-60 cursor-pointer bg-rose-600 hover:bg-rose-700 text-white"
              >
                {isSyncingYoutube ? (
                  <i className="fa-solid fa-circle-notch animate-spin text-sm"></i>
                ) : (
                  <RotateCcw className="w-4 h-4 shrink-0" />
                )}
                {isSyncingYoutube ? 'Sincronizando...' : 'Actualizar clases desde YouTube'}
              </button>
            </div>

            {syncProgress && (
              <div className="p-3 bg-cyan-500/12 border border-cyan-500/30 rounded-xl mb-6 text-sky-800 dark:text-cyan-300 text-xs font-bold flex items-center gap-2">
                <i className="fa-solid fa-circle-notch animate-spin"></i> {syncProgress}
              </div>
            )}

            {syncResult && (
              <div className="grid grid-cols-3 gap-3">
                <div className="p-4 bg-emerald-500/12 border border-emerald-500/30 rounded-2xl">
                  <p className="text-[10px] font-black uppercase text-emerald-800/80 dark:text-emerald-400/80 mb-1">Actualizados</p>
                  <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 sbl-tabular">{syncResult.updated}</p>
                </div>
                <div className="p-4 sbl-card-inner rounded-2xl">
                  <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400 mb-1">Omitidos</p>
                  <p className="text-xl font-black text-slate-800 dark:text-slate-200 sbl-tabular">{syncResult.skipped}</p>
                </div>
                <div className="p-4 bg-rose-500/12 border border-rose-500/30 rounded-2xl">
                  <p className="text-[10px] font-black uppercase text-rose-800/80 dark:text-rose-400/80 mb-1">Errores</p>
                  <p className="text-xl font-black text-rose-700 dark:text-rose-300 sbl-tabular">{syncResult.errors}</p>
                </div>
              </div>
            )}
          </div>

          <StaffPushBroadcastCard />
          <PushNotificationSettings />

          {/* Monitor de Salud SQL y Respaldo Institucional */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-sky-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-700 dark:text-[#fad02c]">
                    Diagnóstico Automático
                  </p>
                  <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                    Salud de Esquema SQL en Supabase
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                    Verifica en tiempo real si todas las tablas y columnas del portal están activas en Supabase sin depender de memoria temporal.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={fetchSchemaHealth}
                  disabled={isCheckingSchema}
                  className="px-4 py-2.5 rounded-xl sbl-card-inner hover:opacity-90 font-black text-xs text-slate-800 dark:text-slate-200 flex items-center gap-2 cursor-pointer disabled:opacity-50 sbl-focus-ring"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isCheckingSchema ? 'animate-spin' : ''}`} />
                  <span>{isCheckingSchema ? 'Verificando...' : 'Verificar ahora'}</span>
                </button>
                {currentUserRole === 'admin' && currentUserIsGeneralAdmin && (
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    disabled={isDownloadingBackup}
                    className="px-4 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50 sbl-focus-ring"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isDownloadingBackup ? 'Exportando...' : 'Respaldo JSON'}</span>
                  </button>
                )}
              </div>
            </div>

            {schemaHealth && (
              <div className="space-y-4">
                <div
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    schemaHealth.allHealthy
                      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-500/12 border-amber-500/35 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm font-black">
                    {schemaHealth.allHealthy ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                    )}
                    <span>
                      {schemaHealth.allHealthy
                        ? `Todos los módulos verificados (${schemaHealth.checks.length}/${schemaHealth.checks.length}) están activos en Supabase.`
                        : `${schemaHealth.checks.filter((c) => !c.ok).length} verificación(es) requieren atención SQL abajo.`}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold opacity-80 sbl-tabular">
                    Último chequeo: {new Date(schemaHealth.checkedAt).toLocaleTimeString('es-CL')}
                  </span>
                </div>

                {schemaHealth.memoryFallbacksActive.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-xs font-bold text-rose-800 dark:text-rose-200">
                    Respaldo temporal activo en memoria: {schemaHealth.memoryFallbacksActive.join(' · ')}. Ejecuta los scripts SQL pendientes para hacerlo permanente.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {schemaHealth.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className={`p-3.5 rounded-2xl border flex items-start justify-between gap-2.5 ${
                        chk.ok
                          ? 'sbl-card-inner border-emerald-500/20'
                          : 'bg-amber-500/10 border-amber-500/35'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {chk.category}
                        </p>
                        <p className="text-xs font-black text-slate-900 dark:text-white truncate mt-0.5">
                          {chk.label}
                        </p>
                        <p className={`text-[11px] font-bold mt-0.5 ${chk.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'}`}>
                          {chk.detail}
                        </p>
                      </div>
                      {chk.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Centro de Scripts SQL para Supabase */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-700 dark:text-[#fad02c]">
                Base de Datos Supabase
              </p>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                Scripts SQL Disponibles para Copiar
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Copia y ejecuta el script correspondiente en Supabase (SQL Editor) cuando incorpores nuevas herramientas al portal.
              </p>
            </div>
            <div className="space-y-3">
              {SQL_MIGRATIONS_CATALOG.map((entry, idx) => (
                <SqlScriptBox
                  key={entry.id}
                  title={entry.title}
                  description={entry.description}
                  sql={entry.sql}
                  tone={idx === 0 ? 'amber' : 'neutral'}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECCIÓN EXCLUSIVA ADMINISTRADOR GENERAL: HISTORIAL DE AUDITORÍA */}
      {activeSubTab === 'audit' && currentUserRole === 'admin' && currentUserIsGeneralAdmin && (
        <AdminAuditLogPanel />
      )}

      {/* SECCIÓN EXCLUSIVA ADMINISTRADOR GENERAL: MANTENCIÓN WEB */}
      {activeSubTab === 'maintenance' && currentUserRole === 'admin' && currentUserIsGeneralAdmin && (
        <div className="space-y-6">
          <form onSubmit={handleSaveMaintenance} className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/70 dark:border-white/10">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Wrench className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                      Modo Página en Mantención
                    </h3>
                    <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border ${
                      maintMode
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
                    }`}>
                      {maintMode ? 'ACTIVO (WEB RESTRINGIDA)' : 'INACTIVO (WEB PÚBLICA)'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                    Al activarlo, todo visitante, alumno, docente o administrador regular verá la pantalla institucional de mantención. Solo tú como Administrador General conservarás acceso completo.
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-3 px-4 py-3 rounded-2xl sbl-card-inner border border-rose-500/30 cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  checked={maintMode}
                  onChange={(e) => setMaintMode(e.target.checked)}
                  className="w-5 h-5 accent-rose-600 cursor-pointer"
                />
                <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                  {maintMode ? 'Restringir web activa' : 'Activar mantención'}
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Mensaje Principal de Mantención
                </label>
                <textarea
                  rows={4}
                  maxLength={500}
                  value={maintMessage}
                  onChange={(e) => setMaintMessage(e.target.value)}
                  placeholder="Describe brevemente que el portal está en mejoras..."
                  className="w-full px-4 py-3 sbl-input-glass rounded-2xl text-xs sm:text-sm font-semibold outline-none sbl-focus-ring"
                />
              </div>

              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Frase / Versículo Bíblico Alusivo
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={maintVerse}
                    onChange={(e) => setMaintVerse(e.target.value)}
                    placeholder="Frase bíblica inspiradora..."
                    className="w-full px-4 py-3 sbl-input-glass rounded-2xl text-xs sm:text-sm font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-[#fad02c]" />
                    <span>Sugerencias Bíblicas Rápidas:</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {MAINTENANCE_VERSE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setMaintVerse(preset)}
                        className="px-2.5 py-1.5 rounded-lg sbl-card-inner hover:border-cyan-500/40 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer text-left"
                      >
                        {preset.split('—')[1]?.trim() || 'Usar cita'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200/70 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowMaintenancePreview(true)}
                className="px-5 py-3 rounded-xl sbl-card-inner hover:border-cyan-500/40 text-xs font-black text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer sbl-focus-ring"
              >
                <Eye className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                <span>Previsualizar Pantalla Animada</span>
              </button>

              <button
                type="submit"
                disabled={isSavingMaintenance}
                className={`px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50 sbl-focus-ring ${
                  maintMode
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423]'
                }`}
              >
                <Save className="w-4 h-4" />
                <span>{isSavingMaintenance ? 'Guardando...' : 'Guardar Estado de Mantención'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALES */}
      
      {/* Modal Crear/Editar Usuario y Ficha Académica */}
      {(isCreatingUser || isEditingUser) && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="modal-user-title">
          <div className="sbl-glass-strong rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 sm:p-10 relative">
            <div className="flex justify-between items-center mb-6 sticky top-0 bg-transparent z-10 pb-2 border-b border-slate-200/70 dark:border-white/10">
              <h3 id="modal-user-title" className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-xs shrink-0">
                  {isCreatingUser ? <UserPlus className="w-5 h-5" /> : <Edit2 className="w-5 h-5" />}
                </span>
                <div>
                  <span>{isCreatingUser ? 'Nuevo Usuario' : 'Editar Usuario y Ficha'}</span>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-normal">
                    {userForm.role === 'student' ? 'Datos personales y configuración de carrera' : 'Datos del docente / administrador'}
                  </p>
                </div>
              </h3>
              <button 
                type="button"
                onClick={closeAllModals}
                aria-label="Cerrar modal de usuario"
                className="p-2.5 rounded-full sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-colors cursor-pointer sbl-focus-ring"
                title="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mb-5 p-4 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-800 dark:text-rose-200 text-xs sm:text-sm font-bold flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span>{modalError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setModalError(null)}
                  className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
                  aria-label="Cerrar alerta de error"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <form onSubmit={isCreatingUser ? handleCreateUser : handleUpdateUser} className="space-y-6">
              {/* Sección 1: Datos de Acceso y Contacto */}
              <div className="space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c] flex items-center gap-2">
                  <Fingerprint className="w-4 h-4" />
                  <span>Información de Cuenta y Contacto</span>
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Nombre Completo *</label>
                    <input 
                      type="text" 
                      required
                      value={userForm.full_name}
                      onChange={(e) => setUserForm({...userForm, full_name: e.target.value})}
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">
                      Email (Acceso) {isCreatingUser && '*'}
                    </label>
                    <input 
                      type="email" 
                      required={isCreatingUser}
                      value={userForm.email}
                      onChange={(e) => setUserForm({...userForm, email: e.target.value})}
                      placeholder={isCreatingUser ? 'correo@ejemplo.com' : 'Opcional si no posee correo'}
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">
                      Contraseña {isEditingUser && <span className="normal-case text-slate-500 dark:text-slate-400 font-normal">(dejar vacío para conservar)</span>}
                    </label>
                    <input 
                      type="password" 
                      required={isCreatingUser}
                      value={userForm.password}
                      onChange={(e) => setUserForm({...userForm, password: e.target.value})}
                      placeholder={isCreatingUser ? "Mínimo 6 caracteres" : "••••••••"}
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Rol de Usuario</label>
                    <select 
                      value={userForm.role}
                      onChange={(e) => setUserForm({...userForm, role: e.target.value as any})}
                      disabled={userForm.role === 'admin' && currentUserRole !== 'admin'}
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm cursor-pointer sbl-focus-ring disabled:opacity-60"
                    >
                      <option value="student">Estudiante</option>
                      <option value="teacher">Profesor / Docente</option>
                      {(currentUserRole === 'admin' || userForm.role === 'admin') && (
                        <option value="admin">Administrador</option>
                      )}
                    </select>
                    {currentUserRole !== 'admin' && (
                      <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 ml-1">
                        Tu cuenta figura como Docente: solo un Administrador (o desde la tabla profiles en Supabase) puede asignar el rol Administrador.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">RUT (Identificación)</label>
                    <input 
                      type="text" 
                      value={userForm.rut}
                      onChange={(e) => setUserForm({...userForm, rut: e.target.value})}
                      placeholder="Ej: 12.345.678-9"
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Teléfono / WhatsApp</label>
                    <input 
                      type="text" 
                      value={userForm.phone}
                      onChange={(e) => setUserForm({...userForm, phone: e.target.value})}
                      placeholder="Ej: +56 9 1234 5678"
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Ciudad / Comuna</label>
                    <input 
                      type="text" 
                      value={userForm.city}
                      onChange={(e) => setUserForm({...userForm, city: e.target.value})}
                      placeholder="Ej: Temuco, Santiago"
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Iglesia</label>
                    <input 
                      type="text" 
                      value={userForm.church_name}
                      onChange={(e) => setUserForm({...userForm, church_name: e.target.value})}
                      placeholder="Nombre de la congregación"
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Pastor o Referencia</label>
                    <input 
                      type="text" 
                      value={userForm.pastor_reference}
                      onChange={(e) => setUserForm({...userForm, pastor_reference: e.target.value})}
                      placeholder="Nombre del pastor o referente"
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Contacto de Emergencia</label>
                    <input 
                      type="text" 
                      value={userForm.emergency_contact}
                      onChange={(e) => setUserForm({...userForm, emergency_contact: e.target.value})}
                      placeholder="Nombre y teléfono de emergencia"
                      className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                    />
                  </div>
                </div>

                {currentUserRole === 'admin' && !currentUserIsGeneralAdmin && !hasAnyGeneralAdmin && isEditingUser?.id === currentUserId && (
                  <div className="mt-2 p-4 rounded-2xl sbl-card-inner border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs font-bold text-amber-900 dark:text-[#fad02c]">
                      Aún no hay Administrador General asignado. Puedes activar tu propia cuenta ahora mismo.
                    </p>
                    <button
                      type="button"
                      disabled={isClaimingGeneralAdmin}
                      onClick={handleClaimGeneralAdmin}
                      className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {isClaimingGeneralAdmin ? 'Activando...' : 'Activar Administrador General'}
                    </button>
                  </div>
                )}

                {currentUserIsGeneralAdmin && userForm.role === 'admin' && (
                  <label className="mt-2 flex items-start gap-3 p-4 rounded-2xl sbl-card-inner border border-rose-500/35 bg-rose-500/8 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={userForm.is_general_admin}
                      onChange={(e) => setUserForm({ ...userForm, is_general_admin: e.target.checked })}
                      className="w-4 h-4 mt-0.5 accent-rose-600 cursor-pointer shrink-0"
                    />
                    <div className="space-y-0.5">
                      <span className="text-xs font-black text-rose-800 dark:text-rose-300 block">
                        Perfil Administrador General (Acceso Exclusivo)
                      </span>
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block">
                        Autoriza a este administrador a eliminar estudiantes permanentemente y restringir la web pública en modo Mantención.
                      </span>
                    </div>
                  </label>
                )}
              </div>

              {/* Sección 2: Trayectoria Académica y Financiera (Solo para estudiantes) */}
              {userForm.role === 'student' && (
                <div className="space-y-4 pt-4 border-t border-slate-200/70 dark:border-white/10">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c] flex items-center gap-2">
                      <GraduationCap className="w-4 h-4" />
                      <span>Parámetros Académicos, Modalidad y Finanzas</span>
                    </h4>
                    <span className="text-[10px] text-slate-600 dark:text-slate-400 font-medium">Permite null / "Por completar"</span>
                  </div>

                  {/* Selector de Modalidad */}
                  <div className="p-4 rounded-2xl sbl-card-inner border-cyan-500/25 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <label className="text-xs font-black uppercase text-sky-800 dark:text-cyan-300 flex items-center gap-1.5">
                          <CheckCircle className="w-4 h-4 text-sky-700 dark:text-cyan-300" />
                          <span>Modalidad del Estudiante</span>
                        </label>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                          Define si el alumno es regular, participa como oyente libre o ya egresó como graduado de 6° año.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 sbl-glass-subtle p-1.5 rounded-xl shrink-0">
                        <button
                          type="button"
                          onClick={() => setUserForm({ ...userForm, student_type: 'regular' })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                            userForm.student_type !== 'auditor' && userForm.student_type !== 'graduate'
                              ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          Regular
                        </button>
                        <button
                          type="button"
                          onClick={() => setUserForm({ ...userForm, student_type: 'auditor' })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                            userForm.student_type === 'auditor'
                              ? 'bg-cyan-600 text-white dark:bg-cyan-500 dark:text-[#041423] shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          Oyente / Libre
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setUserForm((prev) => ({
                              ...prev,
                              student_type: 'graduate',
                              current_group_level: 6,
                              year_level: 6,
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                            userForm.student_type === 'graduate'
                              ? 'bg-violet-600 text-white dark:bg-violet-500 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          Graduado
                        </button>
                      </div>
                    </div>

                    {userForm.student_type === 'auditor' ? (
                      <div className="p-3 bg-cyan-500/10 border border-cyan-500/25 rounded-xl text-slate-800 dark:text-cyan-100 text-xs flex items-start gap-2.5">
                        <Info className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0 mt-0.5" />
                        <div className="space-y-1 text-[11px]">
                          <p className="font-bold">Modo Alumno Oyente activado:</p>
                          <ul className="list-disc list-inside space-y-0.5 text-slate-700 dark:text-cyan-100/90">
                            <li>El alumno <strong>ingresa con su usuario y clave</strong> y tiene acceso a clases grabadas y biblioteca.</li>
                            <li><strong>Exento de cobros</strong>: No se le exigirá matrícula ni cuotas mensuales en su panel ni finanzas.</li>
                            <li><strong>Asistencia libre</strong>: No se le exige porcentaje de asistencia obligatoria.</li>
                            <li><strong>Restricción de certificados</strong>: No podrá emitir certificados oficiales de notas ni matrícula.</li>
                          </ul>
                        </div>
                      </div>
                    ) : userForm.student_type === 'graduate' ? (
                      <div className="p-3 bg-violet-500/10 border border-violet-500/25 rounded-xl text-slate-800 dark:text-violet-100 text-xs flex items-start gap-2.5">
                        <GraduationCap className="w-4 h-4 text-violet-700 dark:text-violet-300 shrink-0 mt-0.5" />
                        <div className="space-y-1 text-[11px]">
                          <p className="font-bold">Perfil Alumno Graduado activado (egresado de 6° Año):</p>
                          <ul className="list-disc list-inside space-y-0.5 text-slate-700 dark:text-violet-100/90">
                            <li>Mantiene acceso al portal, <strong>clases grabadas, biblioteca y comunidad</strong>.</li>
                            <li><strong>Exento de pagos y responsabilidades</strong>: Sin matrícula, sin cuotas mensuales ni alertas de asistencia obligatoria.</li>
                            <li>Funciona con las mismas exenciones administrativas que el perfil Oyente.</li>
                          </ul>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        ✓ Estudiante regular: afecto a arancel mensual, matrícula, asistencia y habilitado para descargar certificados de notas y matrícula.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Año de Ingreso</label>
                      <input 
                        type="number" 
                        min="2015"
                        max="2035"
                        placeholder="Por completar"
                        value={userForm.admission_year}
                        onChange={(e) => setUserForm({...userForm, admission_year: e.target.value})}
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs sbl-focus-ring sbl-tabular"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Fecha Exacta Ingreso</label>
                      <input 
                        type="date" 
                        value={userForm.admission_date}
                        onChange={(e) => setUserForm({...userForm, admission_date: e.target.value})}
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs sbl-focus-ring sbl-tabular"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Inicio de Cobros</label>
                      <input 
                        type="date" 
                        value={userForm.billing_start_date}
                        onChange={(e) => setUserForm({...userForm, billing_start_date: e.target.value})}
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs sbl-focus-ring sbl-tabular"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">
                        Cese de Cobros {userForm.academic_status !== 'active' && <span className="text-amber-500">*</span>}
                      </label>
                      <input 
                        type="date" 
                        value={userForm.billing_end_date}
                        onChange={(e) => setUserForm({...userForm, billing_end_date: e.target.value})}
                        placeholder="Sin cese (activo)"
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs sbl-focus-ring sbl-tabular"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Grupo Actual (Año)</label>
                      <select 
                        value={userForm.current_group_level}
                        onChange={(e) => setUserForm({...userForm, current_group_level: parseInt(e.target.value, 10)})}
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs cursor-pointer sbl-focus-ring"
                      >
                        <option value={1}>1° Año</option>
                        <option value={2}>2° Año</option>
                        <option value={3}>3° Año</option>
                        <option value={4}>4° Año (Grupo Actual)</option>
                        <option value={5}>5° Año</option>
                        <option value={6}>6° Año</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Ronda Curricular</label>
                      <select 
                        value={userForm.curriculum_round}
                        onChange={(e) => setUserForm({...userForm, curriculum_round: parseInt(e.target.value, 10)})}
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs cursor-pointer sbl-focus-ring"
                      >
                        <option value={1}>1ª Vuelta (Módulos activos)</option>
                        <option value={2}>2ª Vuelta (Recuperación pendientes)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Estado Académico</label>
                      <select 
                        value={userForm.academic_status}
                        onChange={(e) => handleAcademicStatusChange(e.target.value as any)}
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs cursor-pointer sbl-focus-ring"
                      >
                        <option value="active">Activo</option>
                        <option value="suspended">Suspendido</option>
                        <option value="withdrawn">Retirado</option>
                        <option value="graduated">Graduado</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Versión del Plan</label>
                      <input 
                        type="text" 
                        value={userForm.curriculum_plan_version}
                        onChange={(e) => setUserForm({...userForm, curriculum_plan_version: e.target.value})}
                        className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs sbl-focus-ring"
                      />
                    </div>
                  </div>

                  {/* Excepciones de Acceso a Clases Grabadas */}
                  <div className="p-4 rounded-2xl sbl-card-inner border-cyan-500/25 space-y-4">
                    <div className="space-y-1">
                      <label className="text-xs font-black uppercase text-sky-800 dark:text-[#fad02c] flex items-center gap-1.5">
                        <Unlock className="w-4 h-4" />
                        <span>Acceso a Clases Grabadas (Excepciones)</span>
                      </label>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                        Por defecto accede solo a su grupo actual (<strong>{userForm.current_group_level}° Año</strong>) en módulos liberados. Habilita años adicionales o módulos puntuales si necesita recuperar o adelantar ramos.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Años Adicionales Habilitados</span>
                      <div className="flex flex-wrap gap-2">
                        {[1, 2, 3, 4, 5, 6].map((yr) => {
                          const isCurrent = Number(userForm.current_group_level) === yr;
                          const isChecked = isCurrent || userForm.unlocked_years.includes(yr);
                          return (
                            <button
                              key={yr}
                              type="button"
                              disabled={isCurrent}
                              onClick={() => {
                                setUserForm((prev) => ({
                                  ...prev,
                                  unlocked_years: prev.unlocked_years.includes(yr)
                                    ? prev.unlocked_years.filter((y) => y !== yr)
                                    : [...prev.unlocked_years, yr],
                                }));
                              }}
                              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer disabled:cursor-default ${
                                isCurrent
                                  ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] opacity-90'
                                  : isChecked
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'sbl-glass-subtle text-slate-700 dark:text-slate-300 hover:border-cyan-500/40'
                              }`}
                            >
                              {yr}° Año {isCurrent ? '(Actual)' : isChecked ? '✓' : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <details className="group">
                      <summary className="text-[11px] font-black text-sky-800 dark:text-cyan-300 cursor-pointer select-none hover:underline">
                        Desbloquear módulos individuales ({userForm.unlocked_modules.length} seleccionado{userForm.unlocked_modules.length === 1 ? '' : 's'})
                      </summary>
                      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/60 dark:border-white/10">
                        {(dynamicUnlockModules.length > 0
                          ? [1, 2, 3, 4, 5, 6]
                              .map((yr) => ({
                                yearLabel: `${yr}° Año`,
                                mods: dynamicUnlockModules
                                  .filter((m) => m.year_level === yr)
                                  .map((m) => ({
                                    id: m.id,
                                    title: m.academic_year ? `${m.title} (${m.academic_year})` : m.title,
                                  })),
                              }))
                              .filter((grp) => grp.mods.length > 0)
                          : Object.entries(CLASSES_BY_YEAR).map(([yearLabel, mods]) => ({
                              yearLabel,
                              mods: mods.map((m) => ({ id: m.id, title: m.title })),
                            }))
                        ).map(({ yearLabel, mods }) => (
                          <div key={yearLabel} className="space-y-1.5">
                            <p className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
                              {yearLabel}
                            </p>
                            <div className="space-y-1">
                              {mods.map((mod) => {
                                const selected = userForm.unlocked_modules.includes(mod.id);
                                return (
                                  <label
                                    key={mod.id}
                                    className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={selected}
                                      onChange={() => {
                                        setUserForm((prev) => ({
                                          ...prev,
                                          unlocked_modules: selected
                                            ? prev.unlocked_modules.filter((id) => id !== mod.id)
                                            : [...prev.unlocked_modules, mod.id],
                                        }));
                                      }}
                                      className="w-3.5 h-3.5 accent-[#0a3352] dark:accent-[#fad02c] rounded cursor-pointer"
                                    />
                                    <span className="truncate">{mod.title}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1">Observaciones Académicas / Notas de Secretaría</label>
                    <textarea 
                      rows={2}
                      value={userForm.academic_notes}
                      onChange={(e) => setUserForm({...userForm, academic_notes: e.target.value})}
                      placeholder="Ej: Ingresó directo en 4° Año 2026. Materias 1° a 3° quedan para 2ª vuelta..."
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none font-bold text-xs sbl-focus-ring"
                    />
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-slate-200/70 dark:border-white/10 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeAllModals}
                  className="px-5 py-3 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  disabled={isLoading}
                  className="bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black py-3 px-8 rounded-xl shadow-md transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer sbl-focus-ring text-xs uppercase tracking-wider"
                >
                  {isLoading ? <i className="fa-solid fa-circle-notch animate-spin text-sm"></i> : (isCreatingUser ? "CREAR USUARIO" : "GUARDAR CAMBIOS")}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal de Registro de Ingreso */}
      {isAddingIncome && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="modal-income-title">
          <div className="sbl-glass-strong rounded-3xl w-full max-w-lg p-6 sm:p-9 shadow-2xl animate-scale-up">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 rounded-2xl flex items-center justify-center shadow-xs shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <h3 id="modal-income-title" className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">Registrar Ingreso</h3>
              </div>
              <button 
                type="button" 
                onClick={() => setIsAddingIncome(false)} 
                aria-label="Cerrar modal de ingreso"
                className="p-2 sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 rounded-full transition-colors cursor-pointer sbl-focus-ring"
                title="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateIncome} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Concepto / Descripción</label>
                <input 
                  required 
                  type="text" 
                  placeholder="Ej: Mensualidad Marzo, Matrícula..."
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none font-bold text-sm sbl-focus-ring"
                  value={incomeForm.description}
                  onChange={(e) => setIncomeForm({...incomeForm, description: e.target.value})}
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Monto ($)</label>
                  <input 
                    required 
                    type="number" 
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none font-bold text-sm sbl-focus-ring sbl-tabular"
                    value={incomeForm.amount}
                    onChange={(e) => setIncomeForm({...incomeForm, amount: Number(e.target.value)})}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Fecha</label>
                  <input 
                    required 
                    type="date" 
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none font-bold text-sm sbl-focus-ring sbl-tabular"
                    value={incomeForm.date}
                    onChange={(e) => setIncomeForm({...incomeForm, date: e.target.value})}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Categoría</label>
                <input 
                  type="text" 
                  list="income-categories"
                  required
                  placeholder="Ej: Mensualidad, Matrícula, Donación..."
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none font-bold text-sm sbl-focus-ring"
                  value={incomeForm.category}
                  onChange={(e) => setIncomeForm({...incomeForm, category: e.target.value})}
                />
                <datalist id="income-categories">
                  <option value="Mensualidad" />
                  <option value="Matrícula" />
                  <option value="Donación" />
                  <option value="Otro" />
                </datalist>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Asociar a Alumno (Opcional)</label>
                <select 
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none font-bold text-sm cursor-pointer sbl-focus-ring"
                  value={incomeForm.user_id}
                  onChange={(e) => setIncomeForm({...incomeForm, user_id: e.target.value})}
                >
                  <option value="">Ingreso General</option>
                  {allUsers.filter(u => u.role === 'student').map(u => (
                    <option key={u.id} value={u.id}>{u.full_name}</option>
                  ))}
                </select>
              </div>

              <div className="pt-2">
                <button 
                  type="submit" 
                  disabled={isLoading}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-3.5 px-6 rounded-xl font-black shadow-md transition-all disabled:opacity-50 cursor-pointer sbl-focus-ring"
                >
                  {isLoading ? 'REGISTRANDO...' : 'REGISTRAR INGRESO'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal Registrar Gasto */}
      {isAddingExpense && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="modal-expense-title">
          <div className="sbl-glass-strong rounded-3xl shadow-2xl w-full max-w-md p-6 sm:p-9">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] rounded-2xl flex items-center justify-center shadow-xs shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <h3 id="modal-expense-title" className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">Registrar Gasto</h3>
              </div>
              <button 
                type="button" 
                onClick={() => setIsAddingExpense(false)} 
                aria-label="Cerrar modal de gasto"
                className="p-2 sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 rounded-full transition-colors cursor-pointer sbl-focus-ring"
                title="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddExpense} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Descripción</label>
                <input 
                  type="text" 
                  required
                  placeholder="Ej: Pago Zoom Mensual"
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({...expenseForm, description: e.target.value})}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Monto ($)</label>
                <input 
                  type="number" 
                  required
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({...expenseForm, amount: parseInt(e.target.value)})}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                />
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Categoría</label>
                  <input 
                    type="text" 
                    required
                    list="expense-categories"
                    value={expenseForm.category}
                    onChange={(e) => setExpenseForm({...expenseForm, category: e.target.value})}
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring"
                  />
                  <datalist id="expense-categories">
                    <option value="Plataformas" />
                    <option value="Sueldos" />
                    <option value="Materiales" />
                    <option value="Servicios" />
                    <option value="Otro" />
                  </datalist>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Año</label>
                  <input 
                    type="number" 
                    required
                    value={expenseForm.year}
                    onChange={(e) => setExpenseForm({...expenseForm, year: parseInt(e.target.value)})}
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Fecha</label>
                <input 
                  type="date" 
                  required
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm({...expenseForm, date: e.target.value})}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                />
              </div>
              <div className="pt-2">
                <button 
                  type="submit" 
                  disabled={isLoading}
                  className="w-full bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black py-3.5 px-6 rounded-xl shadow-md transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer sbl-focus-ring"
                >
                  {isLoading ? <i className="fa-solid fa-circle-notch animate-spin text-lg"></i> : "GUARDAR GASTO"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal Añadir Histórico */}
      {isAddingHistory && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="modal-history-title">
          <div className="sbl-glass-strong rounded-3xl shadow-2xl w-full max-w-md p-6 sm:p-9">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] rounded-2xl flex items-center justify-center shadow-xs shrink-0">
                  <History className="w-5 h-5" />
                </div>
                <h3 id="modal-history-title" className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">Registro Histórico</h3>
              </div>
              <button 
                type="button" 
                onClick={() => setIsAddingHistory(false)} 
                aria-label="Cerrar modal de histórico"
                className="p-2 sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 rounded-full transition-colors cursor-pointer sbl-focus-ring"
                title="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddHistory} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Año</label>
                <input 
                  type="number" 
                  required
                  value={historyForm.year}
                  onChange={(e) => setHistoryForm({...historyForm, year: parseInt(e.target.value)})}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Ingresos Totales ($)</label>
                <input 
                  type="number" 
                  required
                  value={historyForm.total_income}
                  onChange={(e) => setHistoryForm({...historyForm, total_income: parseInt(e.target.value)})}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Egresos Totales ($)</label>
                <input 
                  type="number" 
                  required
                  value={historyForm.total_expenses}
                  onChange={(e) => setHistoryForm({...historyForm, total_expenses: parseInt(e.target.value)})}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm sbl-focus-ring sbl-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase ml-1 tracking-wider">Resumen / Notas</label>
                <textarea 
                  value={historyForm.summary}
                  onChange={(e) => setHistoryForm({...historyForm, summary: e.target.value})}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-bold text-sm h-24 sbl-focus-ring"
                />
              </div>
              <div className="pt-2">
                <button 
                  type="submit" 
                  disabled={isLoading}
                  className="w-full bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black py-3.5 px-6 rounded-xl shadow-md transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer sbl-focus-ring"
                >
                  {isLoading ? <i className="fa-solid fa-circle-notch animate-spin text-lg"></i> : "GUARDAR REGISTRO"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
      <BulkPromotionModal
        isOpen={isBulkPromotionOpen}
        onClose={() => setIsBulkPromotionOpen(false)}
        allUsers={allUsers}
        onPromoted={onRefreshUsers}
      />

      {/* Modal Confirmación Eliminar Alumno (Solo Administrador General) */}
      {deleteTargetStudent && createPortal(
        <div
          className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-student-title"
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-md p-6 sm:p-8 shadow-2xl border border-rose-500/40 space-y-5 animate-scale-up">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="modal-delete-student-title" className="text-lg font-black text-slate-900 dark:text-white">
                    Eliminar Estudiante
                  </h3>
                  <p className="text-[11px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    Acción Exclusiva Administrador General
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteTargetStudent(null);
                  setDeleteConfirmText('');
                }}
                aria-label="Cerrar confirmación de eliminación"
                className="p-2 rounded-xl sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-xs text-slate-800 dark:text-rose-100 space-y-1.5">
              <p>
                Estás a punto de eliminar permanentemente a{' '}
                <strong className="font-black text-rose-800 dark:text-white">{deleteTargetStudent.full_name}</strong>{' '}
                ({deleteTargetStudent.email}).
              </p>
              <p className="text-[11px] opacity-90">
                Se eliminará su cuenta de acceso y sus registros de notas, asistencias, pagos, progreso, solicitudes y certificados asociados. Esta acción no se puede deshacer.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Escribe ELIMINAR para confirmar
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="ELIMINAR"
                className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-black uppercase outline-none sbl-focus-ring"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTargetStudent(null);
                  setDeleteConfirmText('');
                }}
                className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingStudent || deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'}
                onClick={handleDeleteStudent}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingStudent ? 'Eliminando...' : 'Eliminar Permanentemente'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Previsualización Pantalla de Mantención */}
      {showMaintenancePreview && createPortal(
        <div className="fixed inset-0 z-[10001] overflow-y-auto bg-slate-950">
          <div className="sticky top-0 z-50 bg-[#0a3352] border-b border-white/15 px-4 py-2.5 flex items-center justify-between gap-3 text-white text-xs">
            <span className="font-bold">
              Vista previa en tiempo real · Pantalla de Mantención SBL
            </span>
            <button
              type="button"
              onClick={() => setShowMaintenancePreview(false)}
              className="px-3.5 py-1.5 rounded-lg bg-[#fad02c] text-[#040c18] font-black cursor-pointer"
            >
              Cerrar Vista Previa
            </button>
          </div>
          <MaintenanceScreen
            settings={{
              ...instSettings,
              maintenance_mode: maintMode,
              maintenance_message: maintMessage,
              maintenance_verse: maintVerse,
            }}
            onGeneralAdminLogin={() => setShowMaintenancePreview(false)}
          />
        </div>,
        document.body
      )}
    </div>
  );
};

export default AdminSection;
