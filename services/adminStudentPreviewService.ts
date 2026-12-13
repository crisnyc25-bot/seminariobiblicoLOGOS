import { Grade, PaymentRecord, UserProfile } from '../types';
import { MODULES_BY_YEAR } from '../constants';

export interface StudentPreviewConfig {
  active: boolean;
  yearLevel: number;
  studentType: 'regular' | 'auditor' | 'graduate';
  simulateDemoData: boolean;
}

export const DEFAULT_STUDENT_PREVIEW_CONFIG: StudentPreviewConfig = {
  active: false,
  yearLevel: 1,
  studentType: 'regular',
  simulateDemoData: true,
};

const STORAGE_KEY = 'sbl_admin_student_preview_v1';

export function readSavedPreviewConfig(): StudentPreviewConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_STUDENT_PREVIEW_CONFIG };
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDENT_PREVIEW_CONFIG };
    const parsed = JSON.parse(raw);
    const yl = Number(parsed?.yearLevel);
    const st = parsed?.studentType;
    return {
      active: Boolean(parsed?.active),
      yearLevel: Number.isInteger(yl) && yl >= 1 && yl <= 6 ? yl : 1,
      studentType:
        st === 'auditor' || st === 'graduate' || st === 'regular' ? st : 'regular',
      simulateDemoData:
        typeof parsed?.simulateDemoData === 'boolean' ? parsed.simulateDemoData : true,
    };
  } catch {
    return { ...DEFAULT_STUDENT_PREVIEW_CONFIG };
  }
}

export function savePreviewConfig(config: StudentPreviewConfig): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignorar errores de sessionStorage
  }
}

export function clearPreviewConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignorar errores de sessionStorage
  }
}

export function buildPreviewStudentProfile(
  realAdmin: UserProfile,
  config: StudentPreviewConfig,
  academicYear: number
): UserProfile {
  const safeYear =
    Number.isInteger(config.yearLevel) && config.yearLevel >= 1 && config.yearLevel <= 6
      ? config.yearLevel
      : 1;
  return {
    ...realAdmin,
    role: 'student',
    is_general_admin: false,
    full_name: `Alumno de Prueba (${safeYear}° Año)`,
    rut: '12.345.678-9',
    year_level: safeYear,
    current_group_level: safeYear,
    current_module_index: config.simulateDemoData ? 1 : 0,
    student_type: config.studentType,
    admission_year: academicYear,
    admission_date: `${academicYear}-03-01`,
    billing_start_date: `${academicYear}-03-01`,
    billing_end_date: `${academicYear}-11-30`,
    academic_status: config.studentType === 'graduate' ? 'graduated' : 'active',
    curriculum_round: 1,
    church_name: 'Iglesia de Prueba SBL',
    city: 'Santiago',
    phone: '+56 9 0000 0000',
    unlocked_years: [],
    unlocked_modules: [],
  };
}

export function buildSandboxStudentDataset(
  adminUserId: string,
  config: StudentPreviewConfig,
  academicYear: number
): {
  grades: Grade[];
  payments: PaymentRecord[];
  attendanceCount: number;
  progress: Record<string, boolean>;
} {
  if (!config.simulateDemoData) {
    return {
      grades: [],
      payments: [],
      attendanceCount: 0,
      progress: {},
    };
  }

  const safeYear =
    Number.isInteger(config.yearLevel) && config.yearLevel >= 1 && config.yearLevel <= 6
      ? config.yearLevel
      : 1;
  const yearModules = MODULES_BY_YEAR[`${safeYear}° Año`] || ['Módulo Inicial'];
  const firstModule = yearModules[0] || 'Módulo 1';
  const nowIso = new Date().toISOString();

  const grades: Grade[] = [
    {
      id: `preview-grade-1`,
      user_id: adminUserId,
      subject: `${firstModule} (${safeYear}° Año)`,
      grade: 6.5,
      date: `${academicYear}-04-20`,
    },
  ];

  const payments: PaymentRecord[] =
    config.studentType === 'regular'
      ? [
          {
            id: `preview-pay-mat-${academicYear}`,
            user_id: adminUserId,
            item_name: `Matrícula ${academicYear}`,
            status: 'paid',
            updated_at: nowIso,
            category: 'Matrícula',
          },
          {
            id: `preview-pay-mar-${academicYear}`,
            user_id: adminUserId,
            item_name: `Marzo ${academicYear}`,
            status: 'paid',
            updated_at: nowIso,
            category: 'Mensualidad',
          },
          {
            id: `preview-pay-abr-${academicYear}`,
            user_id: adminUserId,
            item_name: `Abril ${academicYear}`,
            status: 'paid',
            updated_at: nowIso,
            category: 'Mensualidad',
          },
        ]
      : [];

  return {
    grades,
    payments,
    attendanceCount: 6,
    progress: {
      [`y${safeYear}-m1`]: true,
    },
  };
}
