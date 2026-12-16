import type { Express, NextFunction, Request, Response, RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AuthUser {
  id: string;
  email: string;
  role: "student" | "teacher" | "admin";
  is_general_admin: boolean;
  full_name: string;
  student_year: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export interface InstitutionalSettingsServer {
  id: string;
  academic_year: number;
  module_hours_default: number;
  enrollment_fee_clp: number;
  monthly_fee_clp: number;
  billing_months_label: string;
  billing_end_month: number;
  billing_end_month_by_year: Record<string, number>;
  bank_name: string;
  account_type: string;
  account_holder: string;
  account_rut: string;
  account_number: string;
  treasury_email: string;
  treasury_whatsapp: string;
  maintenance_mode: boolean;
  maintenance_message: string;
  maintenance_verse: string;
  annual_rotation_schedule?: any | null;
  site_cms_config?: any | null;
  updated_at?: string;
}

export interface PushPrefsRecord {
  calendar: boolean;
  announcements: boolean;
  academic: boolean;
  chat: boolean;
}

export interface DispatchWebPushOptions {
  title: string;
  body: string;
  tab?: string;
  tag?: string;
  preferenceKey: keyof PushPrefsRecord;
  targetYearLevel?: number | null;
  targetUserIds?: string[];
  targetRoles?: Array<"student" | "teacher" | "admin">;
  excludeUserId?: string;
  excludeUserIds?: string[];
}

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ALLOWED_ROLES = new Set(["student", "teacher", "admin"]);

export function isMissingRelationOrSchemaErr(err: any, tableHint: string): boolean {
  const code = String(err?.code || "");
  const msg = String(err?.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "42703" ||
    msg.includes("does not exist") ||
    msg.includes(tableHint.toLowerCase())
  );
}

export function extractBearerTokenFromReq(req: Request): string {
  const authHeader = req.headers.authorization || "";
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}

export interface ServerRouteDeps {
  getSupabaseUrl: () => string;
  hasSupabaseAdminConfig: () => boolean;
  getSupabaseAdmin: () => SupabaseClient<any, "public", any>;
  getSupabaseAuthClient: (token: string) => SupabaseClient<any, "public", any>;
  getSupabaseAnonServerClient: () => SupabaseClient<any, "public", any>;
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => any;
  requireStaff: (req: AuthenticatedRequest, res: Response, next: NextFunction) => any;
  requireAdmin: (req: AuthenticatedRequest, res: Response, next: NextFunction) => any;
  requireGeneralAdmin: (req: AuthenticatedRequest, res: Response, next: NextFunction) => any;
  apiLimiter: RequestHandler;
  strictAdminLimiter: RequestHandler;
  bibleLimiter: RequestHandler;
  bibleSearchLimiter: RequestHandler;
  extractMissingColumnName: (error: any) => string | null;
  isEnvGeneralAdminEmail: (email?: string | null) => boolean;
  mutateProfileWithFallback: (
    supabaseAdmin: SupabaseClient<any, "public", any>,
    mode: "insert" | "update",
    payload: Record<string, any>,
    userId?: string
  ) => Promise<{ error: any; strippedColumns: string[] }>;
  defaultInstitutionalSettings: InstitutionalSettingsServer;
  loadInstitutionalSettingsFromDb: (
    force?: boolean
  ) => Promise<{ settings: InstitutionalSettingsServer; migrationPending: boolean }>;
  setMaintenanceOverride: (next: {
    maintenance_mode: boolean;
    maintenance_message: string;
    maintenance_verse: string;
  }) => void;
  setInstitutionalSettingsCache: (cache: {
    settings: InstitutionalSettingsServer;
    migrationPending: boolean;
    expiresAt: number;
  } | null) => void;
  getMemoryFallbackLabels: () => string[];
  sanitizeAnnualRotationScheduleServer: (raw: any, academicYear: number) => any;
  getDefaultRotationScheduleServer: (academicYear: number) => any;
  setRotationScheduleOverride: (schedule: any | null) => void;
  setSiteCmsOverride: (config: any | null | undefined) => void;
}

export function getDbClientForRequest(req: Request, deps: ServerRouteDeps): SupabaseClient<any, "public", any> {
  if (deps.hasSupabaseAdminConfig()) {
    return deps.getSupabaseAdmin();
  }
  const token = extractBearerTokenFromReq(req);
  return deps.getSupabaseAuthClient(token);
}

export type ExpressApp = Express;
