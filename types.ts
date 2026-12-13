
export enum TabType {
  DASHBOARD = 'dashboard',
  RECORDED_CLASSES = 'recorded_classes',
  DOCUMENTS = 'documents',
  TRANSFER = 'transfer',
  TOOLS = 'tools',
  MY_GRADES = 'my_grades',
  ATTENDANCE = 'attendance',
  CERTIFICATES = 'certificates',
  TEACHER_PANEL = 'teacher_panel',
  ANNOUNCEMENTS = 'announcements',
  CALENDAR = 'calendar',
  BIBLE = 'bible',
  ACADEMIC_PROGRESS = 'academic_progress',
  LIBRARY = 'library',
  ADMINISTRATION = 'administration',
  REQUESTS = 'requests',
  COMMUNITY = 'community',
  PRAYER_WALL = 'prayer_wall'
}

export type RequestCategory =
  | 'absence_justification'
  | 'regular_certificate'
  | 'payment_extension'
  | 'academic_inquiry';

export type RequestStatus = 'pending' | 'in_review' | 'approved' | 'rejected';

export interface StudentRequest {
  id: string;
  user_id: string;
  student_name: string;
  category: RequestCategory;
  subject: string;
  description: string;
  related_module?: string | null;
  related_date?: string | null;
  attachment_url?: string | null;
  status: RequestStatus;
  staff_response?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export type CommunityCategory = 'question' | 'reflection' | 'prayer' | 'resource';

export interface ChatPollOption {
  index: number;
  label: string;
  votes: number;
  voter_ids?: string[];
  voted_by_me?: boolean;
}

export interface ChatPollData {
  id: string;
  question: string;
  options: ChatPollOption[];
  allow_multiple: boolean;
  is_closed: boolean;
  closes_label?: string | null;
  total_votes: number;
  total_voters: number;
  created_by: string;
  created_at: string;
}

export interface CommunityPost {
  id: string;
  channel_key: string;
  module_name?: string | null;
  category: CommunityCategory;
  title: string;
  content: string;
  author_id: string;
  author_name: string;
  author_role: 'student' | 'teacher' | 'admin';
  is_pinned: boolean;
  reply_to_id?: string | null;
  reply_to_author?: string | null;
  reply_to_preview?: string | null;
  mentioned_user_ids?: string[] | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_mime?: string | null;
  attachment_size?: number | null;
  poll_data?: ChatPollData | null;
  created_at: string;
  updated_at?: string;
}

export interface InstitutionalSettings {
  id?: string;
  academic_year: number;
  module_hours_default: number;
  enrollment_fee_clp: number;
  monthly_fee_clp: number;
  billing_months_label: string;
  billing_end_month?: number;
  billing_end_month_by_year?: Record<string, number>;
  bank_name: string;
  account_type: string;
  account_holder: string;
  account_rut: string;
  account_number: string;
  treasury_email: string;
  treasury_whatsapp: string;
  maintenance_mode?: boolean;
  maintenance_message?: string;
  maintenance_verse?: string;
  annual_rotation_schedule?: AnnualRotationSchedule | null;
  updated_at?: string;
}

export interface CommunityComment {
  id: string;
  post_id: string;
  author_id: string;
  author_name: string;
  author_role: 'student' | 'teacher' | 'admin';
  content: string;
  created_at: string;
}

export type AdmissionStatus = 'pending' | 'in_review' | 'needs_correction' | 'approved' | 'rejected';

export interface AdmissionApplication {
  id: string;
  tracking_code?: string | null;
  full_name: string;
  email: string;
  phone: string;
  rut?: string | null;
  city?: string | null;
  church_name?: string | null;
  pastor_reference?: string | null;
  student_type: 'regular' | 'auditor';
  desired_year_level: number;
  motivation: string;
  signature_data?: string | null;
  signed_at?: string | null;
  terms_accepted?: boolean;
  terms_accepted_at?: string | null;
  enrollment_fee_clp?: number;
  monthly_fee_clp?: number;
  academic_approved?: boolean;
  academic_approved_at?: string | null;
  academic_approved_by?: string | null;
  enrollment_paid?: boolean;
  enrollment_paid_at?: string | null;
  enrollment_payment_ref?: string | null;
  status: AdmissionStatus;
  admin_notes?: string | null;
  correction_requested_at?: string | null;
  correction_submitted_at?: string | null;
  created_user_id?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface ModuleProfessorConfig {
  module_name: string;
  professor_name: string;
  hours_count: number;
  updated_at?: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  type: 'urgent' | 'reminder' | 'info' | 'direct';
  created_at: string;
  author: string;
  target_type: 'all' | 'module' | 'student';
  target_id?: string; 
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: 'student' | 'teacher' | 'admin';
  is_general_admin?: boolean;
  rut?: string;
  phone?: string;
  city?: string | null;
  church_name?: string | null;
  pastor_reference?: string | null;
  emergency_contact?: string | null;
  year_level?: number;
  current_module_index?: number;
  participation?: number;
  // Trayectoria Académica (Fase 1)
  admission_year?: number | null;
  admission_date?: string | null;
  billing_start_date?: string | null;
  billing_end_date?: string | null;
  current_group_level?: number | null;
  curriculum_round?: number | null;
  academic_status?: 'active' | 'suspended' | 'withdrawn' | 'graduated';
  student_type?: 'regular' | 'auditor' | 'graduate'; // 'regular' = Alumno regular, 'auditor' = Alumno oyente (exento), 'graduate' = Graduado de 6° año (exento de pagos y responsabilidades)
  curriculum_plan_version?: string | null;
  academic_notes?: string | null;
  unlocked_years?: number[] | null;
  unlocked_modules?: string[] | null;
  created_at?: string;
  updated_at?: string;
}

export interface CurriculumModule {
  id: string;
  code: string;
  name: string;
  nominal_year: number; // 1-6
  module_order: number; // 1-4
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

export type StudentModuleStatus = 'pending' | 'enrolled' | 'passed' | 'failed' | 'validated' | 'exempted';

export interface StudentModuleProgress {
  id?: string;
  user_id: string;
  module_id: string;
  status: StudentModuleStatus;
  academic_cycle?: number | null;
  grade?: number | null;
  attendance_percentage?: number | null;
  completed_at?: string | null;
  teacher_id?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
  module?: CurriculumModule;
}

export interface CourseValidationRecord {
  id: string;
  user_id: string;
  student_name?: string;
  student_email?: string;
  module_code: string;
  module_name: string;
  nominal_year: number;
  source_institution: string;
  source_subject: string;
  document_ref?: string | null;
  grade?: number | null;
  academic_cycle?: number | null;
  validated_at: string;
  notes?: string | null;
  validated_by?: string | null;
  validated_by_name?: string | null;
  created_at?: string;
}

export interface ExpenseRecord {
  id: string;
  description: string;
  amount: number;
  category: string;
  date: string;
  created_at: string;
}

export interface HistoricalRecord {
  id: string;
  year: number;
  total_income: number;
  total_expenses: number;
  summary?: string;
}

export interface Grade {
  id: string;
  user_id: string;
  subject: string;
  grade: number;
  date: string;
}

export interface PaymentRecord {
  id: string;
  user_id: string;
  item_name: string;
  status: 'paid' | 'pending' | 'late';
  updated_at: string;
  amount?: number;
  category?: string;
}

export interface AttendanceRecord {
  id: string;
  user_id: string;
  year: string;
  module: string;
  timestamp: string;
  class_date?: string;
  source?: string;
}

export interface ClassModule {
  id: string;
  title: string;
  description: string;
  playlistUrl: string;
  icon: string;
  headerClass: string;
  videoCount?: number;
  thumbnail?: string;
  cycle?: number | null;
  yearLevel?: number;
  isCustom?: boolean;
  isReleased?: boolean;
  accessible?: boolean;
  lockReason?: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  description: string;
  url: string;
  icon: string;
  accentClass: string;
}

export interface ToolItem {
  id: string;
  name: string;
  description: string;
  url: string;
  icon: string;
  colorClass: string;
}

export type CalendarEventCategory =
  | 'class'
  | 'exam'
  | 'assignment'
  | 'payment'
  | 'special'
  | 'holiday';

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  event_date: string; // YYYY-MM-DD
  start_time?: string | null;
  end_time?: string | null;
  category: CalendarEventCategory;
  target_year_level: number | null; // null = Todos (1°-6°), 1..6 = nivel específico
  module_name?: string | null;
  location_or_link?: string | null;
  is_urgent: boolean;
  created_by?: string | null;
  author_name: string;
  created_at: string;
  updated_at?: string;
  source?: 'calendar_events' | 'legacy_announcement';
}

export interface PushPreferences {
  calendar: boolean;
  announcements: boolean;
  academic: boolean;
  chat: boolean;
}

export interface PushDeviceSummary {
  id: string;
  device_label: string;
  endpoint_preview: string;
  preferences: PushPreferences;
  is_active: boolean;
  created_at: string;
  last_notified_at?: string | null;
}

export type HighlightToneType = 'gold' | 'cyan' | 'emerald' | 'rose';

export interface BibleStudyNoteRecord {
  id?: string;
  verse_key: string;
  book_id: string;
  chapter_id: string;
  version_id: string;
  version_label: string;
  reference: string;
  verse_num: string;
  verse_text: string;
  highlight?: HighlightToneType | null;
  bookmarked?: boolean;
  note?: string;
  module_tag?: string | null;
  updated_at: string;
}

export type PastoralLogCategory = 'pastoral' | 'academic' | 'financial' | 'attendance';
export type PastoralLogStatus = 'active' | 'resolved';

export interface RetentionPastoralLog {
  id: string;
  student_id: string;
  author_id?: string | null;
  author_name: string;
  category: PastoralLogCategory;
  note: string;
  follow_up_date?: string | null;
  status: PastoralLogStatus;
  created_at: string;
  updated_at: string;
}

export type PrayerCategory = 'health' | 'family' | 'studies' | 'ministry' | 'gratitude' | 'general';

export interface PrayerRequestItem {
  id: string;
  author_name: string;
  is_anonymous: boolean;
  is_mine: boolean;
  can_manage: boolean;
  category: PrayerCategory;
  title: string;
  content: string;
  is_answered: boolean;
  answered_testimony?: string | null;
  answered_at?: string | null;
  pray_count: number;
  i_am_praying: boolean;
  created_at: string;
  updated_at: string;
}

export interface BibleReadingProgressItem {
  id?: string;
  plan_id: string;
  module_name: string;
  book_id: string;
  chapter_id: string;
  chapter_ref: string;
  completed_at: string;
}

export type FinancialAgreementType =
  | 'scholarship'
  | 'family_discount'
  | 'fixed_fee'
  | 'payment_agreement';

export type FinancialAgreementScope = 'monthly' | 'enrollment' | 'both';

export interface StudentFinancialAgreement {
  id: string;
  user_id: string;
  student_name?: string;
  student_email?: string;
  student_year?: number | null;
  agreement_type: FinancialAgreementType;
  title: string;
  discount_percent: number;
  custom_enrollment_clp?: number | null;
  custom_monthly_clp?: number | null;
  applies_to: FinancialAgreementScope;
  academic_year: number;
  valid_from?: string | null;
  valid_until?: string | null;
  installments_note?: string | null;
  notes?: string | null;
  is_active: boolean;
  created_by?: string | null;
  created_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type RotationPeriodStatus = 'completed' | 'active' | 'upcoming';

export interface AnnualRotationCell {
  year_level: number;
  period_index: number;
  module_name: string;
  professor_name?: string | null;
  notes?: string | null;
}

export interface AnnualRotationPeriod {
  period_index: number;
  label: string;
  start_date: string;
  end_date: string;
  status: RotationPeriodStatus;
}

export interface AnnualRotationSchedule {
  academic_year: number;
  periods: AnnualRotationPeriod[];
  cells: AnnualRotationCell[];
  general_notes?: string | null;
  updated_at?: string;
  updated_by_name?: string | null;
}

