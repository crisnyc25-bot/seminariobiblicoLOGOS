export type AuditCategory =
  | 'grades'
  | 'attendance'
  | 'payments'
  | 'scholarships'
  | 'users'
  | 'admissions'
  | 'validations'
  | 'settings'
  | 'system';

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_email: string | null;
  actor_role: 'student' | 'teacher' | 'admin' | 'system';
  category: AuditCategory;
  action: string;
  entity_type: string;
  entity_id: string | null;
  target_user_id: string | null;
  target_label: string | null;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export const VALID_AUDIT_CATEGORIES: AuditCategory[] = [
  'grades',
  'attendance',
  'payments',
  'scholarships',
  'users',
  'admissions',
  'validations',
  'settings',
  'system',
];

export const AUDIT_CATEGORY_META: Record<
  AuditCategory,
  { label: string; badgeClass: string }
> = {
  grades: {
    label: 'Calificaciones',
    badgeClass: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border-indigo-500/30',
  },
  attendance: {
    label: 'Asistencia',
    badgeClass: 'bg-cyan-500/15 text-sky-800 dark:text-cyan-300 border-cyan-500/30',
  },
  payments: {
    label: 'Finanzas y Pagos',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  },
  scholarships: {
    label: 'Becas y Convenios',
    badgeClass: 'bg-amber-500/15 text-amber-900 dark:text-[#fad02c] border-amber-500/35',
  },
  users: {
    label: 'Usuarios y Ciclos',
    badgeClass: 'bg-violet-500/15 text-violet-800 dark:text-violet-300 border-violet-500/30',
  },
  admissions: {
    label: 'Admisión y Matrícula',
    badgeClass: 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/30',
  },
  validations: {
    label: 'Convalidaciones',
    badgeClass: 'bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-500/30',
  },
  settings: {
    label: 'Parámetros y Rotación',
    badgeClass: 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30',
  },
  system: {
    label: 'Sistema y Seguridad',
    badgeClass: 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/30',
  },
};

export function formatAuditActorRole(role: string | null | undefined): string {
  switch (String(role || '').toLowerCase()) {
    case 'admin':
      return 'Administración';
    case 'teacher':
      return 'Docente';
    case 'student':
      return 'Estudiante';
    default:
      return 'Sistema';
  }
}

export function formatAuditActionLabel(action: string): string {
  const map: Record<string, string> = {
    grade_saved: 'Nota registrada / editada',
    grade_deleted: 'Nota eliminada',
    attendance_created: 'Asistencia manual registrada',
    attendance_deleted: 'Asistencia eliminada',
    student_request_reviewed: 'Solicitud estudiantil revisada',
    student_module_index_updated: 'Avance de módulo ajustado',
    student_payment_updated: 'Estado de pago actualizado',
    finance_income_created: 'Ingreso registrado en tesorería',
    finance_expense_created: 'Egreso registrado en tesorería',
    finance_history_created: 'Registro histórico guardado',
    agreement_created: 'Beca o convenio creado',
    agreement_updated: 'Beca o convenio actualizado',
    agreement_deleted: 'Beca o convenio eliminado',
    user_created: 'Usuario creado',
    user_updated: 'Usuario actualizado',
    students_bulk_promoted: 'Promoción masiva ejecutada',
    student_deleted_permanently: 'Alumno eliminado permanentemente',
    admission_stage_updated: 'Etapa de postulación actualizada',
    admission_status_updated: 'Estado de postulación cambiado',
    admission_approved: 'Postulación aprobada y matrícula generada',
    course_validation_created: 'Convalidación registrada',
    course_validation_revoked: 'Convalidación revocada',
    institutional_settings_updated: 'Parámetros institucionales guardados',
    rotation_schedule_updated: 'Rotación anual actualizada',
    maintenance_mode_updated: 'Modo mantención modificado',
    general_admin_claimed: 'Administrador General activado',
    backup_exported: 'Respaldo JSON exportado',
    drive_cleanup_executed: 'Limpieza de Drive ejecutada',
    announcement_deleted: 'Comunicado eliminado',
  };
  return map[action] || action.replace(/_/g, ' ');
}

export function buildAuditExportRows(logs: AuditLogRecord[]): Record<string, string>[] {
  return logs.map((entry) => ({
    Fecha: new Date(entry.created_at).toLocaleString('es-CL'),
    Categoría: AUDIT_CATEGORY_META[entry.category]?.label || entry.category,
    Acción: formatAuditActionLabel(entry.action),
    Responsable: entry.actor_name,
    Rol: formatAuditActorRole(entry.actor_role),
    Correo_Responsable: entry.actor_email || '',
    Afectado_o_Recurso: entry.target_label || entry.entity_id || '',
    Resumen: entry.summary,
    Detalle_JSON: JSON.stringify(entry.details || {}),
  }));
}
