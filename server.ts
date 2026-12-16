import express from "express";
import type { Request, Response, NextFunction } from "express";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { google } from "googleapis";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { Readable } from "stream";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import type {
  AuthUser,
  AuthenticatedRequest,
  InstitutionalSettingsServer,
  ServerRouteDeps,
} from "./server/types.ts";
import {
  ALLOWED_ROLES,
  getDbClientForRequest,
  UUID_REGEX,
} from "./server/types.ts";
import { registerStaffMutationsRoutes } from "./server/routes/staffMutationsRoutes.ts";
import { registerBibleRoutes } from "./server/routes/bibleRoutes.ts";
import { registerGeneralAdminRoutes } from "./server/routes/generalAdminRoutes.ts";
import { registerCalendarAndPushRoutes } from "./server/routes/calendarAndPushRoutes.ts";
import { registerRetentionAndPrayerRoutes } from "./server/routes/retentionAndPrayerRoutes.ts";
import { registerAcademicSchedulesRoutes } from "./server/routes/academicSchedulesRoutes.ts";
import { registerAuditRoutes } from "./server/routes/auditRoutes.ts";
import { registerCmsRoutes } from "./server/routes/cmsRoutes.ts";
import { hasMemoryAuditFallback, recordSensitiveAuditEvent } from "./server/services/auditLogService.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "application/epub+zip",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "video/mp4",
  "application/zip",
  "application/x-zip-compressed"
]);

const BLOCKED_EXTENSIONS = new Set([
  ".html", ".htm", ".svg", ".js", ".mjs", ".cjs", ".exe", ".dll", ".bat", ".cmd", ".sh", ".php", ".py"
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB máximo por archivo
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      const err: any = new Error("Tipo de archivo no permitido por política de seguridad.");
      err.status = 400;
      return cb(err);
    }
    if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.mimetype)) {
      const err: any = new Error("Formato de archivo no permitido. Usa PDF, Office, EPUB, texto, imagen rasterizada, audio/video MP4 o ZIP.");
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  }
});

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;

function isEnvGeneralAdminEmail(email?: string | null): boolean {
  const clean = (email || "").trim().toLowerCase();
  if (!clean) return false;
  const rawList = process.env.GENERAL_ADMIN_EMAILS || "";
  if (!rawList.trim()) return false;
  return rawList
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(clean);
}

function normalizeStudentType(value: unknown): "regular" | "auditor" | "graduate" {
  if (value === "auditor") return "auditor";
  if (value === "graduate") return "graduate";
  return "regular";
}

function getSupabaseUrl(): string {
  let raw = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  raw = raw.replace(/^['"]|['"]$/g, "").replace(/^(?:SUPABASE_URL|VITE_SUPABASE_URL)\s*=\s*/i, "").trim();
  raw = raw.replace(/^['"]|['"]$/g, "").trim();
  if (raw && !/^https?:\/\//i.test(raw) && /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(raw)) {
    raw = `https://${raw}`;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return (parsed.origin + parsed.pathname).replace(/\/+$/, "");
    }
  } catch {
    return "";
  }
  return "";
}

function cleanSupabaseEnvKey(rawValue: string | undefined, varNames: string[]): string {
  let raw = (rawValue || "").trim();
  raw = raw.replace(/^['"]|['"]$/g, "").trim();
  for (const name of varNames) {
    const prefixRe = new RegExp(`^${name}\\s*=\\s*`, "i");
    raw = raw.replace(prefixRe, "").trim();
  }
  return raw.replace(/^['"]|['"]$/g, "").trim();
}

function getSupabaseServiceRoleKey(): string {
  return cleanSupabaseEnvKey(process.env.SUPABASE_SERVICE_ROLE_KEY, ["SUPABASE_SERVICE_ROLE_KEY"]);
}

function getSupabaseAnonKey(): string {
  return cleanSupabaseEnvKey(
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY,
    ["VITE_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY"]
  );
}

function hasSupabaseAdminConfig(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseServiceRoleKey());
}

// Función para obtener el cliente administrativo de forma segura (Lazy Initialization)
function getSupabaseAdmin() {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceRoleKey();
  
  if (!url || !key) {
    throw new Error("Faltan las variables de entorno SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
  }
  
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

// Respaldo seguro usando el token Bearer del propio usuario cuando no existe SERVICE_ROLE_KEY
function getSupabaseAuthClient(userToken: string) {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();

  if (!url || !anonKey) {
    throw new Error("Faltan las variables SUPABASE_URL y VITE_SUPABASE_ANON_KEY.");
  }

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    },
    global: {
      headers: {
        Authorization: `Bearer ${userToken}`
      }
    }
  });
}

function getSupabaseAnonServerClient() {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();

  if (!url || !anonKey) {
    throw new Error("Faltan las variables SUPABASE_URL y VITE_SUPABASE_ANON_KEY.");
  }

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

function getDriveClient(scopes: string[]) {
  const keyString = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!keyString) {
    throw new Error("Configuración de Google Drive faltante.");
  }
  const credentials = JSON.parse(keyString);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes,
  });
  return google.drive({ version: "v3", auth });
}

async function isDriveItemWithinRoot(
  drive: ReturnType<typeof google.drive>,
  targetId: string,
  rootFolderId: string
): Promise<boolean> {
  if (!DRIVE_ID_REGEX.test(targetId) || !DRIVE_ID_REGEX.test(rootFolderId)) {
    return false;
  }
  if (targetId === rootFolderId) {
    return true;
  }

  let currentId: string | undefined = targetId;
  const visited = new Set<string>();

  for (let depth = 0; depth < 12 && currentId; depth++) {
    if (visited.has(currentId)) return false;
    visited.add(currentId);

    const meta = await drive.files.get({
      fileId: currentId,
      fields: "id, parents, trashed",
      supportsAllDrives: true,
    });

    if (meta.data.trashed) return false;
    const parents = meta.data.parents || [];
    if (parents.includes(rootFolderId)) {
      return true;
    }
    currentId = parents[0];
  }
  return false;
}

async function verifyBearerToken(
  token: string
): Promise<{ authUser: AuthUser | null; error?: string; status?: number }> {
  if (!token) {
    return { authUser: null, error: "No autenticado. Inicia sesión nuevamente.", status: 401 };
  }

  const useAdmin = hasSupabaseAdminConfig();
  if (!useAdmin && (!getSupabaseUrl() || !getSupabaseAnonKey())) {
    return {
      authUser: null,
      error: "Falta configurar SUPABASE_URL y las llaves de Supabase en el servidor.",
      status: 503
    };
  }

  const authClient = useAdmin ? getSupabaseAdmin() : getSupabaseAuthClient(token);
  const { data: userData, error: userError } = await authClient.auth.getUser(token);

  if (userError || !userData?.user) {
    return { authUser: null, error: "Sesión inválida o expirada.", status: 401 };
  }

  let profileRes = await authClient
    .from("profiles")
    .select("id, role, is_general_admin, full_name, year_level, current_group_level")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profileRes.error && extractMissingColumnName(profileRes.error)) {
    profileRes = await authClient
      .from("profiles")
      .select("id, role, full_name, year_level, current_group_level")
      .eq("id", userData.user.id)
      .maybeSingle() as any;

    if (profileRes.error && extractMissingColumnName(profileRes.error)) {
      profileRes = await authClient
        .from("profiles")
        .select("id, role, full_name, year_level")
        .eq("id", userData.user.id)
        .maybeSingle() as any;
    }
  }

  const profile = profileRes.data as any;
  if (profileRes.error || !profile) {
    return { authUser: null, error: "Perfil de usuario no autorizado.", status: 403 };
  }

  const normalizedRole = String(profile.role || "").toLowerCase();
  if (!ALLOWED_ROLES.has(normalizedRole)) {
    return { authUser: null, error: "Rol de usuario inválido.", status: 403 };
  }

  const isGeneralAdmin =
    normalizedRole === "admin" &&
    (Boolean(profile.is_general_admin) ||
      userData.user.app_metadata?.is_general_admin === true ||
      isEnvGeneralAdminEmail(userData.user.email));

  const rawYear = Number(profile.current_group_level || profile.year_level || 1);
  const studentYear = Math.min(6, Math.max(1, Number.isFinite(rawYear) ? rawYear : 1));

  return {
    authUser: {
      id: profile.id,
      email: userData.user.email || "",
      role: normalizedRole as "student" | "teacher" | "admin",
      is_general_admin: isGeneralAdmin,
      full_name: profile.full_name || "",
      student_year: studentYear
    }
  };
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const result = await verifyBearerToken(token);

    if (!result.authUser) {
      return res.status(result.status || 401).json({ error: result.error || "No autenticado." });
    }

    req.authUser = result.authUser;
    next();
  } catch (err) {
    console.error("Error verificando sesión:", err);
    return res.status(500).json({ error: "No se pudo verificar la autenticación." });
  }
}

function requireStaff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || (req.authUser.role !== "teacher" && req.authUser.role !== "admin")) {
    return res.status(403).json({ error: "Acceso restringido a docentes y administradores." });
  }
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== "admin") {
    return res.status(403).json({ error: "Acceso restringido exclusivamente a administradores." });
  }
  next();
}

function requireGeneralAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== "admin" || !req.authUser.is_general_admin) {
    return res.status(403).json({ error: "Acceso restringido exclusivamente al Administrador General." });
  }
  next();
}

const SERVER_ACADEMIC_YEAR = Number(process.env.VITE_ACADEMIC_YEAR) || 2026;
const SERVER_DEFAULT_BILLING_END_MONTH = SERVER_ACADEMIC_YEAR === 2026 ? 11 : 12;

const BILLING_MONTH_LABELS_BY_END_MONTH: Record<number, string> = {
  3: "Marzo (1 cuota)",
  4: "Marzo a Abril (2 cuotas)",
  5: "Marzo a Mayo (3 cuotas)",
  6: "Marzo a Junio (4 cuotas)",
  7: "Marzo a Julio (5 cuotas)",
  8: "Marzo a Agosto (6 cuotas)",
  9: "Marzo a Septiembre (7 cuotas)",
  10: "Marzo a Octubre (8 cuotas)",
  11: "Marzo a Noviembre (9 cuotas)",
  12: "Marzo a Diciembre (10 cuotas)",
};

function formatBillingMonthsLabelServer(endMonth: number): string {
  return BILLING_MONTH_LABELS_BY_END_MONTH[endMonth] || "Marzo a Diciembre (10 cuotas)";
}

function sanitizeBillingEndMonth(val: unknown, fallback: number): number {
  const num = Number(val);
  return Number.isInteger(num) && num >= 3 && num <= 12 ? num : fallback;
}

function inferBillingEndMonthFromLabel(label: unknown, academicYear: number): number {
  const raw = typeof label === "string" ? label.trim().toLowerCase() : "";
  if (!raw) return academicYear === 2026 ? 11 : 12;
  // Si quedó exactamente la etiqueta antigua predeterminada en ciclo 2026 sin columna dedicada aún, priorizar Noviembre (11)
  if (academicYear === 2026 && raw === "marzo a diciembre (10 cuotas)") {
    return 11;
  }
  const monthMatches: Array<[string, number]> = [
    ["diciembre", 12],
    ["noviembre", 11],
    ["octubre", 10],
    ["septiembre", 9],
    ["agosto", 8],
    ["julio", 7],
    ["junio", 6],
    ["mayo", 5],
    ["abril", 4],
    ["marzo", 3],
  ];
  for (const [name, num] of monthMatches) {
    if (raw.includes(name)) return num;
  }
  return academicYear === 2026 ? 11 : 12;
}

function sanitizeBillingEndMonthByYear(
  raw: unknown,
  academicYear: number,
  activeEndMonth: number
): Record<string, number> {
  const result: Record<string, number> = {
    "2026": 11,
  };
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const y = Number(k);
      const m = Number(v);
      if (Number.isInteger(y) && y >= 2000 && y <= 2100 && Number.isInteger(m) && m >= 3 && m <= 12) {
        result[String(y)] = m;
      }
    }
  }
  result[String(academicYear)] = activeEndMonth;
  return result;
}

const DEFAULT_INSTITUTIONAL_SETTINGS: InstitutionalSettingsServer = {
  id: "default",
  academic_year: SERVER_ACADEMIC_YEAR,
  module_hours_default: 12,
  enrollment_fee_clp: 10000,
  monthly_fee_clp: 8000,
  billing_months_label: formatBillingMonthsLabelServer(SERVER_DEFAULT_BILLING_END_MONTH),
  billing_end_month: SERVER_DEFAULT_BILLING_END_MONTH,
  billing_end_month_by_year: { "2026": 11 },
  bank_name: "Banco Estado",
  account_type: "Cuenta Corriente",
  account_holder: "IGLESIA METODISTA PENTECOSTAL CAMINO AL CIELO",
  account_rut: "65.007.903-5",
  account_number: "62900106128",
  treasury_email: "seminariobiblicop@gmail.com",
  treasury_whatsapp: "+569 7176 5198",
  maintenance_mode: false,
  maintenance_message:
    "Estamos realizando mejoras en nuestra plataforma para seguir sirviéndote con excelencia académica y espiritual.",
  maintenance_verse:
    "«Todo lo que hagáis, hacedlo de corazón, como para el Señor» — Colosenses 3:23",
  annual_rotation_schedule: null,
  site_cms_config: null,
};

const SERVER_MODULES_BY_YEAR: Record<number, string[]> = {
  1: ["Teología Sistemática", "Hermenéutica", "Pentateuco", "Homilética"],
  2: ["Liderazgo Espiritual", "Libros Históricos", "Evangelios Sinópticos", "Ética Cristiana"],
  3: ["Teología Juanina", "Hechos", "Libros Poéticos", "Romanos y Gálatas"],
  4: ["1° y 2° Corintios", "Libros Proféticos", "Epístolas Paulinas I", "Religiones Comparadas"],
  5: ["Epístolas Paulinas II", "Dinámicas de Grupos Pequeños", "Apocalipsis y Daniel", "Epístolas Universales"],
  6: ["Homilética II", "Historia de la Iglesia", "Hermenéutica II", "Apologética"],
};

function getDefaultRotationScheduleServer(academicYear: number) {
  const y = Number.isInteger(academicYear) && academicYear >= 2000 && academicYear <= 2100 ? academicYear : 2026;
  const nowMonth = new Date().getMonth() + 1;
  const activePeriod = nowMonth >= 10 ? 4 : nowMonth >= 8 ? 3 : nowMonth >= 6 ? 2 : 1;

  const periods = [
    {
      period_index: 1,
      label: "Ciclo 1",
      start_date: `${y}-03-01`,
      end_date: `${y}-05-15`,
      status: activePeriod > 1 ? "completed" : activePeriod === 1 ? "active" : "upcoming",
    },
    {
      period_index: 2,
      label: "Ciclo 2",
      start_date: `${y}-05-18`,
      end_date: `${y}-07-25`,
      status: activePeriod > 2 ? "completed" : activePeriod === 2 ? "active" : "upcoming",
    },
    {
      period_index: 3,
      label: "Ciclo 3",
      start_date: `${y}-08-03`,
      end_date: `${y}-10-10`,
      status: activePeriod > 3 ? "completed" : activePeriod === 3 ? "active" : "upcoming",
    },
    {
      period_index: 4,
      label: "Ciclo 4",
      start_date: `${y}-10-12`,
      end_date: `${y}-11-30`,
      status: activePeriod > 4 ? "completed" : activePeriod === 4 ? "active" : "upcoming",
    },
  ];

  const cells: Array<{
    year_level: number;
    period_index: number;
    module_name: string;
    professor_name: string | null;
    notes: string | null;
  }> = [];

  for (let yearLevel = 1; yearLevel <= 6; yearLevel++) {
    const mods = SERVER_MODULES_BY_YEAR[yearLevel] || [];
    for (let p = 1; p <= 4; p++) {
      cells.push({
        year_level: yearLevel,
        period_index: p,
        module_name: mods[p - 1] || `Módulo ${p}`,
        professor_name: null,
        notes: null,
      });
    }
  }

  return {
    academic_year: y,
    periods,
    cells,
    general_notes: null,
  };
}

function sanitizeAnnualRotationScheduleServer(raw: any, academicYear: number) {
  const base = getDefaultRotationScheduleServer(academicYear);
  if (!raw || typeof raw !== "object") return base;

  const resolvedYear =
    Number.isInteger(Number(raw.academic_year)) && Number(raw.academic_year) >= 2000 && Number(raw.academic_year) <= 2100
      ? Number(raw.academic_year)
      : academicYear;

  const validStatuses = new Set(["completed", "active", "upcoming"]);
  const periodsMap = new Map<number, any>();
  if (Array.isArray(raw.periods)) {
    for (const p of raw.periods) {
      const idx = Number(p?.period_index);
      if (Number.isInteger(idx) && idx >= 1 && idx <= 4) {
        periodsMap.set(idx, p);
      }
    }
  }

  const periods = base.periods.map((defP) => {
    const inc = periodsMap.get(defP.period_index);
    if (!inc) return defP;
    return {
      period_index: defP.period_index,
      label: typeof inc.label === "string" && inc.label.trim() ? inc.label.trim().slice(0, 40) : defP.label,
      start_date:
        typeof inc.start_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(inc.start_date.trim())
          ? inc.start_date.trim()
          : defP.start_date,
      end_date:
        typeof inc.end_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(inc.end_date.trim())
          ? inc.end_date.trim()
          : defP.end_date,
      status: typeof inc.status === "string" && validStatuses.has(inc.status) ? inc.status : defP.status,
    };
  });

  const cellMap = new Map<string, any>();
  if (Array.isArray(raw.cells)) {
    for (const c of raw.cells) {
      const yl = Number(c?.year_level);
      const pi = Number(c?.period_index);
      if (Number.isInteger(yl) && yl >= 1 && yl <= 6 && Number.isInteger(pi) && pi >= 1 && pi <= 4) {
        cellMap.set(`${yl}:${pi}`, c);
      }
    }
  }

  const cells = base.cells.map((defC) => {
    const inc = cellMap.get(`${defC.year_level}:${defC.period_index}`);
    if (!inc) return defC;
    return {
      year_level: defC.year_level,
      period_index: defC.period_index,
      module_name:
        typeof inc.module_name === "string" && inc.module_name.trim()
          ? inc.module_name.trim().slice(0, 120)
          : defC.module_name,
      professor_name:
        typeof inc.professor_name === "string" && inc.professor_name.trim()
          ? inc.professor_name.trim().slice(0, 120)
          : null,
      notes:
        typeof inc.notes === "string" && inc.notes.trim()
          ? inc.notes.trim().slice(0, 220)
          : null,
    };
  });

  return {
    academic_year: resolvedYear,
    periods,
    cells,
    general_notes:
      typeof raw.general_notes === "string" && raw.general_notes.trim()
        ? raw.general_notes.trim().slice(0, 500)
        : null,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : new Date().toISOString(),
    updated_by_name: typeof raw.updated_by_name === "string" ? raw.updated_by_name.slice(0, 120) : null,
  };
}

let serverRotationScheduleOverride: any | null = null;
let serverSiteCmsOverride: any | null | undefined = undefined;

// Respaldo en memoria para modo mantención y mes de cierre en caso de que falte ejecutar la migración SQL de columnas nuevas
let serverMaintenanceOverride: {
  maintenance_mode: boolean;
  maintenance_message: string;
  maintenance_verse: string;
} | null = null;

let serverBillingEndMonthOverride: {
  billing_end_month: number;
  billing_end_month_by_year: Record<string, number>;
  billing_months_label: string;
} | null = null;

let institutionalSettingsCache: {
  settings: InstitutionalSettingsServer;
  migrationPending: boolean;
  expiresAt: number;
} | null = null;

async function loadInstitutionalSettingsFromDb(
  force = false
): Promise<{ settings: InstitutionalSettingsServer; migrationPending: boolean }> {
  if (!force && institutionalSettingsCache && Date.now() < institutionalSettingsCache.expiresAt) {
    return {
      settings: institutionalSettingsCache.settings,
      migrationPending: institutionalSettingsCache.migrationPending,
    };
  }

  let settings: InstitutionalSettingsServer = { ...DEFAULT_INSTITUTIONAL_SETTINGS };
  let migrationPending = false;

  try {
    if (getSupabaseUrl() && (hasSupabaseAdminConfig() || getSupabaseAnonKey())) {
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAnonServerClient();
      const { data, error } = await client
        .from("institutional_settings")
        .select("*")
        .eq("id", "default")
        .maybeSingle();

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any).code || "");
        if (code === "42P01" || code === "PGRST205" || msg.includes("institutional_settings") || msg.includes("does not exist")) {
          migrationPending = true;
        }
      } else if (data) {
        const academicYear = Number(data.academic_year) || DEFAULT_INSTITUTIONAL_SETTINGS.academic_year;
        const hasBillingEndMonthCol = Object.prototype.hasOwnProperty.call(data, "billing_end_month") && data.billing_end_month !== null;
        const rawEndMonth = Number(data.billing_end_month);
        const billingEndMonth =
          hasBillingEndMonthCol && Number.isInteger(rawEndMonth) && rawEndMonth >= 3 && rawEndMonth <= 12
            ? rawEndMonth
            : serverBillingEndMonthOverride?.billing_end_month ??
              inferBillingEndMonthFromLabel(data.billing_months_label, academicYear);

        const rawLabel =
          typeof data.billing_months_label === "string" && data.billing_months_label.trim()
            ? data.billing_months_label.trim()
            : "";
        const resolvedLabel =
          !hasBillingEndMonthCol && academicYear === 2026 && rawLabel === "Marzo a Diciembre (10 cuotas)" && !serverBillingEndMonthOverride
            ? formatBillingMonthsLabelServer(billingEndMonth)
            : rawLabel || serverBillingEndMonthOverride?.billing_months_label || formatBillingMonthsLabelServer(billingEndMonth);

        const billingEndMonthByYear = sanitizeBillingEndMonthByYear(
          data.billing_end_month_by_year ?? serverBillingEndMonthOverride?.billing_end_month_by_year,
          academicYear,
          billingEndMonth
        );

        settings = {
          ...DEFAULT_INSTITUTIONAL_SETTINGS,
          ...data,
          academic_year: academicYear,
          module_hours_default: Number(data.module_hours_default) || DEFAULT_INSTITUTIONAL_SETTINGS.module_hours_default,
          enrollment_fee_clp: Number.isFinite(Number(data.enrollment_fee_clp))
            ? Number(data.enrollment_fee_clp)
            : DEFAULT_INSTITUTIONAL_SETTINGS.enrollment_fee_clp,
          monthly_fee_clp: Number.isFinite(Number(data.monthly_fee_clp))
            ? Number(data.monthly_fee_clp)
            : DEFAULT_INSTITUTIONAL_SETTINGS.monthly_fee_clp,
          billing_end_month: billingEndMonth,
          billing_end_month_by_year: billingEndMonthByYear,
          billing_months_label: resolvedLabel,
          maintenance_mode:
            typeof data.maintenance_mode === "boolean"
              ? data.maintenance_mode
              : Boolean(serverMaintenanceOverride?.maintenance_mode),
          maintenance_message:
            typeof data.maintenance_message === "string" && data.maintenance_message.trim()
              ? data.maintenance_message
              : serverMaintenanceOverride?.maintenance_message || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_message,
          maintenance_verse:
            typeof data.maintenance_verse === "string" && data.maintenance_verse.trim()
              ? data.maintenance_verse
              : serverMaintenanceOverride?.maintenance_verse || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_verse,
          annual_rotation_schedule:
            data.annual_rotation_schedule && typeof data.annual_rotation_schedule === "object"
              ? sanitizeAnnualRotationScheduleServer(data.annual_rotation_schedule, academicYear)
              : serverRotationScheduleOverride
                ? sanitizeAnnualRotationScheduleServer(serverRotationScheduleOverride, academicYear)
                : null,
          site_cms_config:
            serverSiteCmsOverride !== undefined
              ? serverSiteCmsOverride
              : Object.prototype.hasOwnProperty.call(data, "site_cms_config")
                ? data.site_cms_config ?? null
                : null,
        };
      }
    }
  } catch (err: any) {
    console.warn("[Settings] Error leyendo institutional_settings:", err?.message || err);
  }

  if (serverRotationScheduleOverride && !settings.annual_rotation_schedule) {
    settings.annual_rotation_schedule = sanitizeAnnualRotationScheduleServer(
      serverRotationScheduleOverride,
      settings.academic_year
    );
  }

  if (serverSiteCmsOverride !== undefined) {
    settings.site_cms_config = serverSiteCmsOverride;
  }

  if (serverBillingEndMonthOverride) {
    const hasColInDb = Object.prototype.hasOwnProperty.call(settings, "updated_at") && typeof (settings as any).billing_end_month === "number";
    if (!hasColInDb) {
      settings.billing_end_month = serverBillingEndMonthOverride.billing_end_month;
      settings.billing_end_month_by_year = serverBillingEndMonthOverride.billing_end_month_by_year;
      settings.billing_months_label = serverBillingEndMonthOverride.billing_months_label;
    }
  }

  if (serverMaintenanceOverride && typeof (settings as any).maintenance_mode !== "boolean") {
    settings.maintenance_mode = serverMaintenanceOverride.maintenance_mode;
    settings.maintenance_message = serverMaintenanceOverride.maintenance_message;
    settings.maintenance_verse = serverMaintenanceOverride.maintenance_verse;
  } else if (serverMaintenanceOverride) {
    // Si la BD no tenía las columnas y usamos override en memoria
    const hasMaintenanceColumn = Object.prototype.hasOwnProperty.call(settings, "updated_at") && typeof settings.maintenance_mode === "boolean";
    if (!hasMaintenanceColumn) {
      settings.maintenance_mode = serverMaintenanceOverride.maintenance_mode;
      settings.maintenance_message = serverMaintenanceOverride.maintenance_message;
      settings.maintenance_verse = serverMaintenanceOverride.maintenance_verse;
    }
  }

  institutionalSettingsCache = {
    settings,
    migrationPending,
    expiresAt: Date.now() + 60 * 1000,
  };

  return { settings, migrationPending };
}

function extractMissingColumnName(error: any): string | null {
  const msg = String(error?.message || error?.details || "");
  // PostgREST PGRST204: Could not find the 'academic_status' column of 'profiles' in the schema cache
  const pgrstMatch = msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  // Postgres 42703: column "academic_status" of relation "profiles" does not exist
  const pgMatch = msg.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+(?:of relation\s+"?[a-zA-Z0-9_]+"?\s+)?does not exist/i);
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
}

const OPTIONAL_PROFILE_COLUMNS = [
  "updated_at",
  "is_general_admin",
  "student_type",
  "admission_year",
  "admission_date",
  "billing_start_date",
  "billing_end_date",
  "current_group_level",
  "curriculum_round",
  "academic_status",
  "curriculum_plan_version",
  "academic_notes",
  "unlocked_years",
  "unlocked_modules",
  "city",
  "church_name",
  "pastor_reference",
  "emergency_contact",
];

const MODULE_ID_SAFE_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,78}$/;

function sanitizeUnlockedYears(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const clean = new Set<number>();
  for (const val of raw) {
    const n = Number(val);
    if (Number.isInteger(n) && n >= 1 && n <= 6) clean.add(n);
  }
  return Array.from(clean).sort((a, b) => a - b);
}

function sanitizeUnlockedModules(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const clean = new Set<string>();
  for (const val of raw) {
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (MODULE_ID_SAFE_REGEX.test(trimmed)) clean.add(trimmed);
    }
  }
  return Array.from(clean);
}

async function mutateProfileWithFallback(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  mode: "insert" | "update",
  payload: Record<string, any>,
  userId?: string
): Promise<{ error: any; strippedColumns: string[] }> {
  const candidate = { ...payload };
  const strippedColumns: string[] = [];

  for (let attempt = 0; attempt < 15; attempt++) {
    const query =
      mode === "insert"
        ? supabaseAdmin.from("profiles").insert([candidate])
        : supabaseAdmin.from("profiles").update(candidate).eq("id", userId!);

    const { error } = await query;
    if (!error) {
      return { error: null, strippedColumns };
    }

    const code = String((error as any).code || "");
    const msg = String(error.message || "");
    const isMissingCol =
      code === "PGRST204" ||
      code === "42703" ||
      msg.toLowerCase().includes("column") ||
      msg.toLowerCase().includes("schema cache");

    if (!isMissingCol) {
      return { error, strippedColumns };
    }

    const offending = extractMissingColumnName(error);
    if (offending && offending in candidate) {
      delete candidate[offending];
      strippedColumns.push(offending);
      continue;
    }

    // Fallback: remover todas las columnas extendidas pendientes de migración
    let removedAny = false;
    for (const col of OPTIONAL_PROFILE_COLUMNS) {
      if (col in candidate) {
        delete candidate[col];
        strippedColumns.push(col);
        removedAny = true;
      }
    }
    if (!removedAny) {
      return { error, strippedColumns };
    }
  }

  return { error: new Error("No se pudo guardar el perfil por incompatibilidad de columnas."), strippedColumns };
}

export async function createExpressApp(options: { mountStaticAndVite?: boolean } = {}) {
  const { mountStaticAndVite = true } = options;
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Cabeceras de seguridad y CSP compatibles con embeds (YouTube/Drive), PWA y vista previa en iframe
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
        fontSrc: ["'self'", "data:", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
        imgSrc: ["'self'", "data:", "blob:", "https:", "http:"],
        connectSrc: [
          "'self'",
          "https://*.supabase.co",
          "wss://*.supabase.co",
          "https://api.emailjs.com",
          "https://www.googleapis.com",
          "https://scripture.api.bible",
          "ws:",
          "wss:"
        ],
        frameSrc: [
          "'self'",
          "https://www.youtube.com",
          "https://www.youtube-nocookie.com",
          "https://drive.google.com",
          "https://docs.google.com"
        ],
        frameAncestors: [
          "'self'",
          "https://aistudio.google.com",
          "https://*.google.com",
          "https://*.googleusercontent.com",
          "https://*.run.app"
        ],
        mediaSrc: ["'self'", "blob:", "data:", "https:"],
        workerSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    frameguard: false
  }));

  // Protección de origen en peticiones API mutadoras o autenticadas (sin wildcard CORS)
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originUrl = new URL(origin);
        const forwardedHost = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim();
        const rawHost = (req.headers.host || "").split(",")[0]?.trim();
        const allowedHostnames = new Set(
          [forwardedHost?.split(":")[0], rawHost?.split(":")[0]].filter(Boolean) as string[]
        );
        if (allowedHostnames.size > 0 && !allowedHostnames.has(originUrl.hostname)) {
          return res.status(403).json({ error: "Origen no autorizado para consumir la API." });
        }
      } catch {
        return res.status(403).json({ error: "Cabecera Origin inválida." });
      }
    }
    next();
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 240,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Demasiadas solicitudes. Espera unos segundos antes de reintentar." }
  });

  const strictAdminLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Límite de operaciones administrativas alcanzado temporalmente." }
  });

  const staffPaymentLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Límite temporal de actualización de pagos alcanzado. Espera unos minutos." }
  });

  const youtubeRefreshLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Has sincronizado YouTube demasiadas veces seguidas. Intenta en unos minutos." }
  });

  const admissionsLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Has enviado demasiadas postulaciones seguidas. Intenta nuevamente en unos minutos." }
  });

  const bibleLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 45,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Has consultado demasiados pasajes bíblicos seguidos. Espera unos segundos." }
  });

  const bibleSearchLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Límite temporal de búsquedas bíblicas alcanzado. Reintenta en un minuto." }
  });

  app.use("/api", apiLimiter);

  // Middleware para JSON con límite seguro
  app.use(express.json({ limit: "1mb" }));

  // --- BLOQUEO GLOBAL DE API EN MODO MANTENCIÓN (solo Administrador General pasa) ---
  app.use("/api", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const exemptPaths = new Set([
        "/institutional-settings",
        "/health",
        "/auth/me",
        "/general-admin/maintenance",
        "/general-admin/claim",
        "/admin/general-admin-ids",
      ]);
      if (exemptPaths.has(req.path) || req.path.startsWith("/general-admin/")) {
        return next();
      }

      const { settings } = await loadInstitutionalSettingsFromDb();
      if (!settings.maintenance_mode) {
        return next();
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (token) {
        const verified = await verifyBearerToken(token);
        if (verified.authUser?.is_general_admin) {
          return next();
        }
      }

      return res.status(503).json({
        error: "La plataforma está temporalmente en mantención.",
        maintenance: true,
      });
    } catch {
      return next();
    }
  });

  const routeDeps: ServerRouteDeps = {
    getSupabaseUrl,
    hasSupabaseAdminConfig,
    getSupabaseAdmin,
    getSupabaseAuthClient,
    getSupabaseAnonServerClient,
    requireAuth,
    requireStaff,
    requireAdmin,
    requireGeneralAdmin,
    apiLimiter,
    strictAdminLimiter,
    bibleLimiter,
    bibleSearchLimiter,
    extractMissingColumnName,
    isEnvGeneralAdminEmail,
    mutateProfileWithFallback,
    defaultInstitutionalSettings: DEFAULT_INSTITUTIONAL_SETTINGS,
    loadInstitutionalSettingsFromDb,
    setMaintenanceOverride: (next) => {
      serverMaintenanceOverride = next;
    },
    setInstitutionalSettingsCache: (nextCache) => {
      institutionalSettingsCache = nextCache;
    },
    getMemoryFallbackLabels: () => {
      const list: string[] = [];
      if (serverMaintenanceOverride !== null) list.push("Modo mantención temporal en memoria");
      if (serverBillingEndMonthOverride !== null) list.push("Mes de cierre financiero temporal en memoria");
      if (serverRotationScheduleOverride !== null) list.push("Rotación anual temporal en memoria");
      if (serverSiteCmsOverride !== undefined) list.push("Autoadministración CMS temporal en memoria");
      if (hasMemoryAuditFallback()) list.push("Historial de auditoría temporal en memoria");
      return list;
    },
    sanitizeAnnualRotationScheduleServer,
    getDefaultRotationScheduleServer,
    setRotationScheduleOverride: (schedule) => {
      serverRotationScheduleOverride = schedule;
    },
    setSiteCmsOverride: (config) => {
      serverSiteCmsOverride = config;
    },
  };

  registerStaffMutationsRoutes(app, routeDeps);
  registerBibleRoutes(app, routeDeps);
  registerGeneralAdminRoutes(app, routeDeps);
  const { dispatchWebPushNotifications } = registerCalendarAndPushRoutes(app, routeDeps);
  registerRetentionAndPrayerRoutes(app, routeDeps);
  registerAcademicSchedulesRoutes(app, routeDeps);
  registerAuditRoutes(app, routeDeps);
  registerCmsRoutes(app, routeDeps);

  // --- HEALTH CHECK LIGERO & KEEP-ALIVE DE SUPABASE (público, sin exposición de datos) ---
  app.get("/api/health", async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    const timestamp = new Date().toISOString();
    const runtime = process.env.VERCEL || process.env.VERCEL_ENV ? "vercel" : "node";

    const hasAdmin = hasSupabaseAdminConfig();
    const hasAnon = Boolean(getSupabaseUrl() && getSupabaseAnonKey());
    if (!hasAdmin && !hasAnon) {
      return res.status(200).json({ ok: true, status: "ok", db: "unconfigured", runtime, timestamp });
    }

    try {
      const db = hasAdmin ? getSupabaseAdmin() : getSupabaseAnonServerClient();
      const { error } = await db.from("institutional_settings").select("id").limit(1);
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any)?.code || "");
        const schemaOnlyErr =
          code === "42P01" ||
          code === "PGRST205" ||
          msg.includes("does not exist") ||
          msg.includes("schema cache");
        if (!schemaOnlyErr) {
          return res.status(503).json({ ok: false, status: "degraded", db: "error", runtime, timestamp });
        }
      }
      return res.status(200).json({ ok: true, status: "ok", db: "connected", runtime, timestamp });
    } catch {
      return res.status(503).json({ ok: false, status: "degraded", db: "error", runtime, timestamp });
    }
  });

  // --- PERFIL AUTENTICADO ACTUAL (incluye flag is_general_admin) ---
  app.get("/api/auth/me", requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      id: req.authUser!.id,
      email: req.authUser!.email,
      role: req.authUser!.role,
      full_name: req.authUser!.full_name,
      is_general_admin: Boolean(req.authUser!.is_general_admin),
    });
  });

  // --- MI PERFIL: LECTURA Y ACTUALIZACIÓN DIRECTA DE DATOS DE CONTACTO Y CONGREGACIÓN ---
  app.get("/api/profile/me", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: profile, error } = await client
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (error || !profile) {
        return res.status(404).json({ error: "No se encontró tu perfil de usuario." });
      }

      let meta: Record<string, any> = {};
      if (hasSupabaseAdminConfig()) {
        try {
          const { data: authData } = await getSupabaseAdmin().auth.admin.getUserById(userId);
          meta = (authData?.user?.user_metadata as Record<string, any>) || {};
        } catch {
          // Ignorar fallback metadata
        }
      }

      res.json({
        profile: {
          ...profile,
          city: (profile as any).city ?? meta.city ?? "",
          church_name: (profile as any).church_name ?? meta.church_name ?? "",
          pastor_reference: (profile as any).pastor_reference ?? meta.pastor_reference ?? "",
          emergency_contact: (profile as any).emergency_contact ?? meta.emergency_contact ?? "",
        },
      });
    } catch (error: any) {
      console.error("Error cargando perfil propio:", error);
      res.status(500).json({ error: error?.message || "No se pudo cargar tu perfil." });
    }
  });

  app.patch("/api/profile/me", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const body = req.body || {};

      const cleanText = (val: unknown, maxLen: number): string | null => {
        if (val === null || val === undefined) return null;
        if (typeof val !== "string") return null;
        const trimmed = val.trim().slice(0, maxLen);
        return trimmed.length > 0 ? trimmed : null;
      };

      const phone = cleanText(body.phone, 40);
      const city = cleanText(body.city, 80);
      const churchName = cleanText(body.church_name, 140);
      const pastorReference = cleanText(body.pastor_reference, 140);
      const emergencyContact = cleanText(body.emergency_contact, 140);

      if (phone && !/^[+0-9()\s.-]{6,40}$/.test(phone)) {
        return res.status(400).json({ error: "Ingresa un teléfono o WhatsApp válido (solo dígitos, espacios, +, -, paréntesis)." });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

      if (hasSupabaseAdminConfig()) {
        const supabaseAdmin = getSupabaseAdmin();
        const updates: Record<string, any> = {
          phone,
          city,
          church_name: churchName,
          pastor_reference: pastorReference,
          emergency_contact: emergencyContact,
          updated_at: new Date().toISOString(),
        };

        const { error: profileErr } = await mutateProfileWithFallback(supabaseAdmin, "update", updates, userId);
        if (profileErr) throw profileErr;

        // Respaldo transparente en user_metadata para conservar campos complementarios si aún no se corre la migración SQL
        try {
          const { data: existingAuth } = await supabaseAdmin.auth.admin.getUserById(userId);
          const currentMeta = (existingAuth?.user?.user_metadata as Record<string, any>) || {};
          await supabaseAdmin.auth.admin.updateUserById(userId, {
            user_metadata: {
              ...currentMeta,
              phone: phone || "",
              city: city || "",
              church_name: churchName || "",
              pastor_reference: pastorReference || "",
              emergency_contact: emergencyContact || "",
            },
          });
        } catch {
          // No bloquear si metadata falla
        }

        const { data: updatedProfile } = await supabaseAdmin
          .from("profiles")
          .select("*")
          .eq("id", userId)
          .maybeSingle();

        return res.json({
          success: true,
          profile: {
            ...(updatedProfile || {}),
            phone: phone ?? (updatedProfile as any)?.phone ?? "",
            city: city ?? (updatedProfile as any)?.city ?? "",
            church_name: churchName ?? (updatedProfile as any)?.church_name ?? "",
            pastor_reference: pastorReference ?? (updatedProfile as any)?.pastor_reference ?? "",
            emergency_contact: emergencyContact ?? (updatedProfile as any)?.emergency_contact ?? "",
          },
        });
      }

      // Fallback con token autenticado del propio usuario (RLS permite UPDATE en su propia fila)
      const userClient = getSupabaseAuthClient(token);
      const { error: rlsErr } = await userClient
        .from("profiles")
        .update({ phone, updated_at: new Date().toISOString() })
        .eq("id", userId);
      if (rlsErr) throw rlsErr;

      const { data: updatedProfile } = await userClient
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      return res.json({
        success: true,
        profile: {
          ...(updatedProfile || {}),
          phone: phone ?? "",
          city: city ?? "",
          church_name: churchName ?? "",
          pastor_reference: pastorReference ?? "",
          emergency_contact: emergencyContact ?? "",
        },
      });
    } catch (error: any) {
      console.error("Error actualizando perfil propio:", error);
      res.status(500).json({ error: error?.message || "No se pudieron guardar tus datos personales." });
    }
  });

  // --- RUTA ADMINISTRATIVA: CREAR USUARIO ---
  app.post("/api/admin/create-user", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    let createdAuthUserId: string | null = null;
    try {
      const { 
        email, 
        password, 
        full_name, 
        role, 
        is_general_admin,
        rut, 
        phone, 
        year_level, 
        current_module_index,
        admission_year,
        admission_date,
        billing_start_date,
        billing_end_date,
        current_group_level,
        curriculum_round,
        academic_status,
        student_type,
        curriculum_plan_version,
        academic_notes,
        unlocked_years,
        unlocked_modules,
        city,
        church_name,
        pastor_reference,
        emergency_contact
      } = req.body || {};

      const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const normalizedName = typeof full_name === "string" ? full_name.trim() : "";
      const normalizedRole = typeof role === "string" ? role.trim().toLowerCase() : "student";
      const wantGeneralAdmin = Boolean(is_general_admin) && normalizedRole === "admin";

      if (!normalizedEmail || !normalizedEmail.includes("@")) {
        return res.status(400).json({ error: "Correo electrónico inválido." });
      }
      if (!normalizedName || normalizedName.length < 2) {
        return res.status(400).json({ error: "El nombre completo es obligatorio." });
      }
      if (typeof password !== "string" || password.length < 6) {
        return res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres." });
      }
      if (!ALLOWED_ROLES.has(normalizedRole)) {
        return res.status(400).json({ error: "Rol especificado no válido." });
      }
      if (normalizedRole === "admin" && req.authUser?.role !== "admin") {
        return res.status(403).json({ error: "Solo un administrador puede crear cuentas con rol administrador." });
      }
      if (wantGeneralAdmin && !req.authUser?.is_general_admin) {
        return res.status(403).json({ error: "Solo el Administrador General puede otorgar permisos de Administrador General." });
      }
      if (billing_start_date && billing_end_date && billing_end_date < billing_start_date) {
        return res.status(400).json({ error: "La fecha de cese de cobros no puede ser anterior a la fecha de inicio de cobros." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets del servidor para crear usuarios."
        });
      }

      const supabaseAdmin = getSupabaseAdmin();

      // 1. Crear usuario en Auth (guarda flag is_general_admin en app_metadata protegido)
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: normalizedName },
        app_metadata: wantGeneralAdmin ? { is_general_admin: true } : {}
      });

      if (authError || !authData?.user) {
        return res.status(400).json({ error: authError?.message || "No se pudo crear el usuario en autenticación." });
      }
      createdAuthUserId = authData.user.id;

      // 2. Crear perfil en la tabla profiles
      const profileData: Record<string, any> = {
        id: authData.user.id, 
        full_name: normalizedName, 
        role: normalizedRole, 
        is_general_admin: wantGeneralAdmin,
        email: normalizedEmail,
        rut: rut ? String(rut).trim() : null,
        phone: phone ? String(phone).trim() : null,
        year_level: Number(year_level) || Number(current_group_level) || 1,
        current_module_index: Number(current_module_index) || 0,
        student_type: normalizeStudentType(student_type)
      };

      if (admission_year !== undefined) profileData.admission_year = admission_year;
      if (admission_date !== undefined) profileData.admission_date = admission_date || null;
      if (billing_start_date !== undefined) profileData.billing_start_date = billing_start_date || null;
      if (billing_end_date !== undefined) profileData.billing_end_date = billing_end_date || null;
      if (current_group_level !== undefined) profileData.current_group_level = current_group_level;
      if (curriculum_round !== undefined) profileData.curriculum_round = curriculum_round;
      if (academic_status !== undefined) profileData.academic_status = academic_status;
      if (curriculum_plan_version !== undefined) profileData.curriculum_plan_version = curriculum_plan_version;
      if (academic_notes !== undefined) profileData.academic_notes = academic_notes || null;
      if (unlocked_years !== undefined) profileData.unlocked_years = sanitizeUnlockedYears(unlocked_years);
      if (unlocked_modules !== undefined) profileData.unlocked_modules = sanitizeUnlockedModules(unlocked_modules);
      if (city !== undefined) profileData.city = typeof city === "string" && city.trim() ? city.trim().slice(0, 120) : null;
      if (church_name !== undefined) profileData.church_name = typeof church_name === "string" && church_name.trim() ? church_name.trim().slice(0, 160) : null;
      if (pastor_reference !== undefined) profileData.pastor_reference = typeof pastor_reference === "string" && pastor_reference.trim() ? pastor_reference.trim().slice(0, 160) : null;
      if (emergency_contact !== undefined) profileData.emergency_contact = typeof emergency_contact === "string" && emergency_contact.trim() ? emergency_contact.trim().slice(0, 160) : null;

      const { error: profileError, strippedColumns } = await mutateProfileWithFallback(
        supabaseAdmin,
        "insert",
        profileData
      );

      if (profileError) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
        throw profileError;
      }

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "users",
        action: "user_created",
        entity_type: "profile",
        entity_id: authData.user.id,
        target_user_id: authData.user.id,
        target_label: normalizedName,
        summary: `Cuenta creada para "${normalizedName}" (${normalizedEmail}) con rol ${normalizedRole}${wantGeneralAdmin ? " + Admin General" : ""}.`,
        details: {
          email: normalizedEmail,
          role: normalizedRole,
          is_general_admin: wantGeneralAdmin,
          year_level: profileData.year_level,
          student_type: profileData.student_type,
        },
      });

      res.json({
        success: true,
        user: { id: authData.user.id, email: authData.user.email },
        schemaWarning: strippedColumns.length > 0 ? "Algunos campos avanzados requieren ejecutar las migraciones pendientes en Supabase." : undefined
      });
    } catch (error: any) {
      console.error("Error creando usuario:", error);
      res.status(500).json({ error: error?.message || "Error interno al crear usuario." });
    }
  });

  // --- RUTA ADMINISTRATIVA: ACTUALIZAR USUARIO ---
  app.put("/api/admin/update-user/:userId", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = String(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId || "");
      if (!UUID_REGEX.test(userId)) {
        return res.status(400).json({ error: "Identificador de usuario inválido." });
      }

      const { 
        email, 
        password, 
        full_name, 
        role, 
        is_general_admin,
        rut, 
        phone, 
        year_level, 
        current_module_index,
        admission_year,
        admission_date,
        billing_start_date,
        billing_end_date,
        current_group_level,
        curriculum_round,
        academic_status,
        student_type,
        curriculum_plan_version,
        academic_notes,
        unlocked_years,
        unlocked_modules,
        city,
        church_name,
        pastor_reference,
        emergency_contact
      } = req.body || {};

      const rawEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const normalizedName = typeof full_name === "string" ? full_name.trim() : "";
      const normalizedRole = typeof role === "string" ? role.trim().toLowerCase() : "student";

      if (rawEmail && !rawEmail.includes("@")) {
        return res.status(400).json({ error: "El formato del correo electrónico es inválido." });
      }
      if (!normalizedName || normalizedName.length < 2) {
        return res.status(400).json({ error: "El nombre completo es obligatorio." });
      }
      if (password && (typeof password !== "string" || password.length < 6)) {
        return res.status(400).json({ error: "La nueva contraseña debe tener al menos 6 caracteres." });
      }
      if (!ALLOWED_ROLES.has(normalizedRole)) {
        return res.status(400).json({ error: "Rol especificado no válido." });
      }
      if (billing_start_date && billing_end_date && billing_end_date < billing_start_date) {
        return res.status(400).json({ error: "La fecha de cese de cobros no puede ser anterior a la fecha de inicio de cobros." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets del servidor para actualizar credenciales de usuario."
        });
      }

      const supabaseAdmin = getSupabaseAdmin();

      // Prevenir que un profesor modifique o promueva cuentas administrador
      let targetQuery = await supabaseAdmin
        .from("profiles")
        .select("role, email, is_general_admin")
        .eq("id", userId)
        .maybeSingle();

      if (targetQuery.error && extractMissingColumnName(targetQuery.error)) {
        targetQuery = await supabaseAdmin
          .from("profiles")
          .select("role, email")
          .eq("id", userId)
          .maybeSingle() as any;
      }

      const targetProfile = targetQuery.data as any;
      if (!targetProfile) {
        return res.status(404).json({ error: "Usuario no encontrado." });
      }

      if (
        req.authUser?.role !== "admin" &&
        (String(targetProfile.role).toLowerCase() === "admin" || normalizedRole === "admin")
      ) {
        return res.status(403).json({ error: "Solo un administrador puede gestionar cuentas con rol administrador." });
      }

      const { data: existingAuthLookup } = await supabaseAdmin.auth.admin.getUserById(userId).catch(() => ({ data: null as any }));
      const targetCurrentlyGeneralAdmin =
        Boolean(targetProfile.is_general_admin) ||
        existingAuthLookup?.user?.app_metadata?.is_general_admin === true ||
        isEnvGeneralAdminEmail(targetProfile.email || existingAuthLookup?.user?.email);

      const requestedGeneralAdmin =
        typeof is_general_admin === "boolean"
          ? is_general_admin && normalizedRole === "admin"
          : targetCurrentlyGeneralAdmin && normalizedRole === "admin";

      if (
        (targetCurrentlyGeneralAdmin || requestedGeneralAdmin !== targetCurrentlyGeneralAdmin) &&
        !req.authUser?.is_general_admin
      ) {
        return res.status(403).json({
          error: "Solo un Administrador General puede modificar cuentas o permisos de Administrador General."
        });
      }

      // 1. Actualizar Auth solo cuando corresponde o existe usuario en auth.users
      const effectiveEmail = rawEmail || (typeof targetProfile.email === "string" ? targetProfile.email.trim().toLowerCase() : "");
      try {
        const existingAuthData = existingAuthLookup;
        if (existingAuthData?.user) {
          const authUpdates: any = {
            user_metadata: { full_name: normalizedName }
          };
          const currentAuthEmail = (existingAuthData.user.email || "").trim().toLowerCase();
          if (effectiveEmail && effectiveEmail.includes("@") && effectiveEmail !== currentAuthEmail) {
            authUpdates.email = effectiveEmail;
            authUpdates.email_confirm = true;
          }
          if (password) {
            authUpdates.password = password;
          }
          if (req.authUser?.is_general_admin && typeof is_general_admin === "boolean") {
            authUpdates.app_metadata = {
              ...(existingAuthData.user.app_metadata || {}),
              is_general_admin: requestedGeneralAdmin
            };
          }
          const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, authUpdates);
          if (authError) {
            return res.status(400).json({ error: authError.message || "Error actualizando credenciales de acceso." });
          }
        } else if (password) {
          return res.status(400).json({ error: "No se encontró cuenta de autenticación vinculada para cambiar contraseña." });
        }
      } catch (authLookupErr: any) {
        if (password || (rawEmail && rawEmail !== (targetProfile.email || "").trim().toLowerCase())) {
          return res.status(400).json({ error: authLookupErr?.message || "No se pudieron actualizar las credenciales en Auth." });
        }
      }

      // 2. Actualizar Perfil con tolerancia a columnas aún no migradas en Supabase
      const profileUpdates: Record<string, any> = { 
        full_name: normalizedName, 
        role: normalizedRole, 
        rut: rut ? String(rut).trim() : null,
        phone: phone ? String(phone).trim() : null,
        year_level: Number(year_level) || Number(current_group_level) || 1,
        current_module_index: Number(current_module_index) || 0,
        updated_at: new Date().toISOString()
      };
      if (req.authUser?.is_general_admin && typeof is_general_admin === "boolean") {
        profileUpdates.is_general_admin = requestedGeneralAdmin;
      } else if (normalizedRole !== "admin") {
        profileUpdates.is_general_admin = false;
      }
      if (effectiveEmail) {
        profileUpdates.email = effectiveEmail;
      }

      if (admission_year !== undefined) profileUpdates.admission_year = admission_year;
      if (admission_date !== undefined) profileUpdates.admission_date = admission_date || null;
      if (billing_start_date !== undefined) profileUpdates.billing_start_date = billing_start_date || null;
      if (billing_end_date !== undefined) profileUpdates.billing_end_date = billing_end_date || null;
      if (current_group_level !== undefined) profileUpdates.current_group_level = current_group_level;
      if (curriculum_round !== undefined) profileUpdates.curriculum_round = curriculum_round;
      if (academic_status !== undefined) profileUpdates.academic_status = academic_status;
      if (student_type !== undefined) profileUpdates.student_type = normalizeStudentType(student_type);
      if (curriculum_plan_version !== undefined) profileUpdates.curriculum_plan_version = curriculum_plan_version;
      if (academic_notes !== undefined) profileUpdates.academic_notes = academic_notes || null;
      if (unlocked_years !== undefined) profileUpdates.unlocked_years = sanitizeUnlockedYears(unlocked_years);
      if (unlocked_modules !== undefined) profileUpdates.unlocked_modules = sanitizeUnlockedModules(unlocked_modules);
      if (city !== undefined) profileUpdates.city = typeof city === "string" && city.trim() ? city.trim().slice(0, 120) : null;
      if (church_name !== undefined) profileUpdates.church_name = typeof church_name === "string" && church_name.trim() ? church_name.trim().slice(0, 160) : null;
      if (pastor_reference !== undefined) profileUpdates.pastor_reference = typeof pastor_reference === "string" && pastor_reference.trim() ? pastor_reference.trim().slice(0, 160) : null;
      if (emergency_contact !== undefined) profileUpdates.emergency_contact = typeof emergency_contact === "string" && emergency_contact.trim() ? emergency_contact.trim().slice(0, 160) : null;

      const { error: profileError, strippedColumns } = await mutateProfileWithFallback(
        supabaseAdmin,
        "update",
        profileUpdates,
        userId
      );

      if (profileError) throw profileError;

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "users",
        action: "user_updated",
        entity_type: "profile",
        entity_id: userId,
        target_user_id: userId,
        target_label: normalizedName,
        summary: `Perfil de "${normalizedName}" actualizado (rol: ${normalizedRole}${academic_status ? `, estado: ${academic_status}` : ""}${password ? ", contraseña restablecida" : ""}).`,
        details: {
          previous_role: targetProfile.role,
          new_role: normalizedRole,
          year_level: profileUpdates.year_level,
          current_group_level: current_group_level ?? null,
          academic_status: academic_status ?? null,
          student_type: student_type ?? null,
          password_reset: Boolean(password),
          is_general_admin: requestedGeneralAdmin,
        },
      });

      res.json({
        success: true,
        schemaWarning: strippedColumns.length > 0 ? "Algunos campos avanzados requieren ejecutar las migraciones pendientes en Supabase." : undefined
      });
    } catch (error: any) {
      console.error("Error actualizando usuario:", error);
      res.status(500).json({ error: error?.message || "Error interno al actualizar usuario." });
    }
  });

  // Promoción masiva selectiva de fin de año (solo Administradores)
  app.post("/api/admin/bulk-promote", strictAdminLimiter, requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets del servidor para ejecutar la promoción masiva."
        });
      }

      const sourceYear = Number(req.body?.sourceYear);
      const mode = req.body?.mode === "graduate" ? "graduate" : req.body?.mode === "advance_year" ? "advance_year" : null;
      const rawIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];

      if (!Number.isInteger(sourceYear) || sourceYear < 1 || sourceYear > 6) {
        return res.status(400).json({ error: "Año de origen inválido (debe ser entre 1° y 6° Año)." });
      }
      if (!mode) {
        return res.status(400).json({ error: "Modo de promoción inválido." });
      }
      if (mode === "advance_year" && sourceYear >= 6) {
        return res.status(400).json({ error: "Los alumnos de 6° Año deben promoverse en modalidad Graduado." });
      }

      const uniqueIds = Array.from(
        new Set(
          rawIds
            .filter((id: unknown): id is string => typeof id === "string" && UUID_REGEX.test(id.trim()))
            .map((id: string) => id.trim())
        )
      );

      if (uniqueIds.length === 0 || uniqueIds.length > 500) {
        return res.status(400).json({ error: "Selecciona entre 1 y 500 alumnos válidos para promover." });
      }

      const supabaseAdmin = getSupabaseAdmin();
      const { data: profilesData, error: fetchError } = await supabaseAdmin
        .from("profiles")
        .select("id, role, year_level, current_group_level, student_type, academic_status, billing_end_date")
        .in("id", uniqueIds);

      if (fetchError) {
        throw fetchError;
      }

      const targetRows = (profilesData || []) as Array<Record<string, any>>;
      const targetYear = mode === "graduate" ? 6 : Math.min(6, sourceYear + 1);
      const nowIso = new Date().toISOString();
      const todayDate = nowIso.split("T")[0];

      let updatedCount = 0;
      const skippedIds: string[] = [];

      for (const row of targetRows) {
        if (String(row.role || "").toLowerCase() !== "student") {
          skippedIds.push(row.id);
          continue;
        }
        const rowLevel = Math.min(6, Math.max(1, Number(row.current_group_level || row.year_level || 1)));
        if (rowLevel !== sourceYear) {
          skippedIds.push(row.id);
          continue;
        }

        const updates: Record<string, any> =
          mode === "graduate"
            ? {
                student_type: "graduate",
                academic_status: "graduated",
                year_level: 6,
                current_group_level: 6,
                billing_end_date: row.billing_end_date || todayDate,
                updated_at: nowIso,
              }
            : {
                year_level: targetYear,
                current_group_level: targetYear,
                updated_at: nowIso,
              };

        const { error: updateErr } = await mutateProfileWithFallback(
          supabaseAdmin,
          "update",
          updates,
          row.id
        );

        if (updateErr) {
          skippedIds.push(row.id);
        } else {
          updatedCount += 1;
        }
      }

      if (updatedCount === 0) {
        return res.status(400).json({
          error: "Ninguno de los alumnos seleccionados cumplía los requisitos vigentes para este grupo de origen."
        });
      }

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "users",
        action: "students_bulk_promoted",
        entity_type: "profiles_batch",
        target_label: `${updatedCount} alumno(s) de ${sourceYear}° Año`,
        summary:
          mode === "graduate"
            ? `Promoción masiva a Graduados ejecutada para ${updatedCount} alumno(s) desde ${sourceYear}° Año.`
            : `Promoción masiva de ${sourceYear}° Año a ${targetYear}° Año ejecutada para ${updatedCount} alumno(s).`,
        details: {
          mode,
          source_year: sourceYear,
          target_year: targetYear,
          updated_count: updatedCount,
          skipped_count: skippedIds.length,
        },
      });

      res.json({
        success: true,
        updatedCount,
        skippedCount: skippedIds.length,
        targetYear,
        mode,
      });
    } catch (error: any) {
      console.error("Error en promoción masiva:", error);
      res.status(500).json({ error: error?.message || "Error interno al procesar la promoción masiva." });
    }
  });

  // --- RUTAS STAFF PARA CALIFICACIONES Y PAGOS (RESPALDO ANTE RLS/ESQUEMA) ---
  app.post("/api/staff/grades", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const supabaseAdmin = getDbClientForRequest(req, routeDeps);
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [req.body];
      if (!rawItems.length || rawItems.length > 200) {
        return res.status(400).json({ error: "Cantidad de calificaciones inválida." });
      }

      const savedRows: any[] = [];

      for (const item of rawItems) {
        const targetUserId = String(item?.user_id || "");
        const subject = typeof item?.subject === "string" ? item.subject.trim() : "";
        const numericGrade = Number(item?.grade);
        const dateStr = typeof item?.date === "string" ? item.date.trim() : new Date().toISOString().split("T")[0];
        const existingId = item?.existing_id ? String(item.existing_id) : null;

        if (!UUID_REGEX.test(targetUserId) || !subject || isNaN(numericGrade) || numericGrade < 1.0 || numericGrade > 7.0) {
          return res.status(400).json({ error: "Datos de calificación inválidos (usuario, asignatura o rango 1.0 - 7.0)." });
        }

        const fullPayload: Record<string, any> = {
          user_id: targetUserId,
          subject,
          grade: parseFloat(numericGrade.toFixed(1)),
          date: dateStr,
        };
        if (item?.academic_year !== undefined) fullPayload.academic_year = Number(item.academic_year) || new Date().getFullYear();
        if (item?.level !== undefined) fullPayload.level = Number(item.level) || 1;
        if (item?.subject_name) fullPayload.subject_name = String(item.subject_name).trim();

        const minimalPayload = {
          user_id: targetUserId,
          subject,
          grade: parseFloat(numericGrade.toFixed(1)),
          date: dateStr,
        };

        const runGradeMutation = async (payload: Record<string, any>) => {
          if (existingId) {
            const updateBody = { ...payload };
            delete updateBody.user_id;
            return supabaseAdmin.from("grades").update(updateBody).eq("id", existingId).select();
          }
          return supabaseAdmin.from("grades").insert([payload]).select();
        };

        let { data, error } = await runGradeMutation(fullPayload);
        if (error) {
          const code = String((error as any).code || "");
          const msg = String(error.message || "").toLowerCase();
          if (code === "PGRST204" || code === "42703" || msg.includes("column") || msg.includes("academic_year") || msg.includes("level") || msg.includes("subject_name")) {
            const retryRes = await runGradeMutation(minimalPayload);
            data = retryRes.data;
            error = retryRes.error;
          }
        }
        if (error) throw error;
        if (Array.isArray(data) && data[0]) {
          savedRows.push(data[0]);
        }
      }

      const uniqueTargetIds: string[] = Array.from(
        new Set<string>(rawItems.map((i: any) => String(i?.user_id || "")).filter(Boolean))
      );
      const firstItem = rawItems[0] || {};
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "grades",
        action: "grade_saved",
        entity_type: "grade",
        entity_id: savedRows[0]?.id ? String(savedRows[0].id) : null,
        target_user_id: uniqueTargetIds.length === 1 ? uniqueTargetIds[0] : null,
        summary:
          rawItems.length === 1
            ? `Calificación ${firstItem.existing_id ? "modificada" : "registrada"} en "${firstItem.subject}": ${Number(firstItem.grade).toFixed(1)}.`
            : `${savedRows.length} calificaciones guardadas en lote (ej. "${firstItem.subject || "Módulo"}").`,
        details: {
          count: savedRows.length,
          subject: firstItem.subject || null,
          grade: rawItems.length === 1 ? Number(firstItem.grade) : undefined,
          academic_year: firstItem.academic_year ?? null,
        },
      });

      res.json({ success: true, data: savedRows });
    } catch (error: any) {
      console.error("Error guardando calificaciones en staff API:", error);
      res.status(500).json({ error: error?.message || "No se pudo guardar la calificación." });
    }
  });

  app.delete("/api/staff/grades/:gradeId", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const gradeId = String(Array.isArray(req.params.gradeId) ? req.params.gradeId[0] : req.params.gradeId || "").trim();
      if (!gradeId) {
        return res.status(400).json({ error: "Identificador de nota inválido." });
      }
      const supabaseAdmin = getDbClientForRequest(req, routeDeps);
      const { error } = await supabaseAdmin.from("grades").delete().eq("id", gradeId);
      if (error) throw error;
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "grades",
        action: "grade_deleted",
        entity_type: "grade",
        entity_id: gradeId,
        summary: `Calificación #${gradeId} eliminada del registro académico.`,
        details: { grade_id: gradeId },
      });
      res.json({ success: true });
    } catch (error: any) {
      console.error("Error eliminando nota en staff API:", error);
      res.status(500).json({ error: error?.message || "No se pudo eliminar la calificación." });
    }
  });

  app.post("/api/staff/payments", staffPaymentLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const { user_id, item_name, amount, category, academic_year, payment_kind, installment_month, status } = req.body || {};
      const targetUserId = String(user_id || "").trim();
      const cleanItem = typeof item_name === "string" ? item_name.trim().slice(0, 200) : "";
      const cleanStatus = String(status || "").trim();

      if (!UUID_REGEX.test(targetUserId) || !cleanItem || !["paid", "late", "pending"].includes(cleanStatus)) {
        return res.status(400).json({ error: "Datos de pago inválidos." });
      }

      const supabaseAdmin = getDbClientForRequest(req, routeDeps);
      const nowIso = new Date().toISOString();

      const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
      const cleanCategory = typeof category === "string" && category.trim() ? category.trim().slice(0, 80) : "Mensualidad";
      const defaultAmount = cleanCategory.toLowerCase().includes("matr")
        ? instSettings.enrollment_fee_clp
        : instSettings.monthly_fee_clp;

      const numericAmount = Number(amount);
      const resolvedAmount =
        Number.isFinite(numericAmount) && numericAmount >= 0
          ? Math.round(numericAmount)
          : defaultAmount;

      const parsedYear = Number(academic_year);
      const cleanAcademicYear =
        Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : null;

      const parsedMonth = Number(installment_month);
      const cleanInstallmentMonth =
        Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : null;

      const cleanPaymentKind =
        payment_kind === "enrollment" || payment_kind === "tuition" ? payment_kind : null;

      const candidatePayload: Record<string, any> = {
        user_id: targetUserId,
        item_name: cleanItem,
        amount: resolvedAmount,
        category: cleanCategory,
        academic_year: cleanAcademicYear,
        payment_kind: cleanPaymentKind,
        installment_month: cleanInstallmentMonth,
        status: cleanStatus,
        updated_at: nowIso,
      };

      const OPTIONAL_PAYMENT_COLS = [
        "academic_year",
        "payment_kind",
        "installment_month",
        "category",
        "amount",
        "updated_at",
      ];

      // Buscar filas existentes sin .maybeSingle() para tolerar posibles duplicados históricos
      let existingRows: Array<{ id: string; item_name?: string }> = [];
      const exactLookup = await supabaseAdmin
        .from("payments")
        .select("id, item_name")
        .eq("user_id", targetUserId)
        .eq("item_name", cleanItem)
        .limit(10);

      if (!exactLookup.error && Array.isArray(exactLookup.data) && exactLookup.data.length > 0) {
        existingRows = exactLookup.data as any[];
      } else {
        const ilikeLookup = await supabaseAdmin
          .from("payments")
          .select("id, item_name")
          .eq("user_id", targetUserId)
          .ilike("item_name", cleanItem)
          .limit(10);
        if (!ilikeLookup.error && Array.isArray(ilikeLookup.data) && ilikeLookup.data.length > 0) {
          existingRows = ilikeLookup.data as any[];
        }
      }

      const executePaymentMutation = async (payload: Record<string, any>) => {
        if (existingRows.length > 0) {
          const primaryId = existingRows[0].id;
          const updateBody = { ...payload };
          delete updateBody.user_id;
          const updRes = await supabaseAdmin.from("payments").update(updateBody).eq("id", primaryId).select();
          if (!updRes.error && existingRows.length > 1) {
            const extraIds = existingRows.slice(1).map((r) => r.id).filter(Boolean);
            if (extraIds.length > 0) {
              await supabaseAdmin.from("payments").delete().in("id", extraIds);
            }
          }
          return updRes;
        }
        return supabaseAdmin.from("payments").insert([payload]).select();
      };

      const workingPayload = { ...candidatePayload };
      let result: any = null;
      for (let attempt = 0; attempt <= OPTIONAL_PAYMENT_COLS.length + 1; attempt++) {
        result = await executePaymentMutation(workingPayload);
        if (!result.error) break;

        const code = String(result.error?.code || "");
        const msg = String(result.error?.message || "").toLowerCase();
        const isMissingCol =
          code === "PGRST204" ||
          code === "42703" ||
          msg.includes("column") ||
          msg.includes("schema cache");

        if (!isMissingCol) break;

        const offending = extractMissingColumnName(result.error);
        if (offending && offending in workingPayload && offending !== "user_id" && offending !== "item_name" && offending !== "status") {
          delete workingPayload[offending];
          continue;
        }

        const nextOptional = OPTIONAL_PAYMENT_COLS.find((col) => col in workingPayload);
        if (!nextOptional) break;
        delete workingPayload[nextOptional];
      }

      if (result?.error) {
        const errCode = String(result.error?.code || "");
        const errMsg = String(result.error?.message || "");
        if (errCode === "42501" || errMsg.toLowerCase().includes("row-level security")) {
          return res.status(403).json({
            error: "Permiso denegado por RLS en tabla payments. Configura SUPABASE_SERVICE_ROLE_KEY en Vercel o actualiza las políticas RLS de staff.",
          });
        }
        throw result.error;
      }

      const savedRow = Array.isArray(result?.data) ? result.data[0] || null : null;

      let studentPaymentsList: any[] | null = null;
      try {
        const { data: listRows, error: listErr } = await supabaseAdmin
          .from("payments")
          .select("*")
          .eq("user_id", targetUserId);
        if (!listErr && Array.isArray(listRows)) {
          studentPaymentsList = listRows;
        }
      } catch {
        // Opcional: el cliente mantiene respaldo local si falla lectura
      }

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "payments",
        action: "student_payment_updated",
        entity_type: "payment",
        entity_id: savedRow?.id ? String(savedRow.id) : null,
        target_user_id: targetUserId,
        summary: `Pago "${cleanItem}" actualizado a estado "${cleanStatus}" ($${resolvedAmount.toLocaleString("es-CL")} CLP).`,
        details: {
          item_name: cleanItem,
          status: cleanStatus,
          amount_clp: resolvedAmount,
          category: cleanCategory,
          academic_year: cleanAcademicYear,
        },
      });

      res.json({ success: true, data: savedRow, payments: studentPaymentsList });
    } catch (error: any) {
      console.error("Error actualizando pago en staff API:", error);
      res.status(500).json({ error: error?.message || "No se pudo actualizar el pago." });
    }
  });

  // ==========================================
  // --- ADMISIÓN Y POSTULACIÓN ONLINE ---
  // ==========================================
  const isValidAdmissionSignature = (sig: unknown): sig is string => {
    if (typeof sig !== "string") return false;
    const trimmed = sig.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("data:image/png;base64,")) {
      const b64 = trimmed.slice("data:image/png;base64,".length);
      return b64.length >= 40 && b64.length <= 220000 && /^[A-Za-z0-9+/=]+$/.test(b64);
    }
    if (trimmed.startsWith("TYPED:")) {
      const text = trimmed.slice(6).trim();
      return text.length >= 3 && text.length <= 120;
    }
    return false;
  };

  app.post("/api/admissions/apply", admissionsLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const fullName = typeof body.full_name === "string" ? body.full_name.trim().slice(0, 140) : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 160) : "";
      const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : "";
      const rut = typeof body.rut === "string" ? body.rut.trim().slice(0, 30) : "";
      const city = typeof body.city === "string" ? body.city.trim().slice(0, 80) : "";
      const churchName = typeof body.church_name === "string" ? body.church_name.trim().slice(0, 140) : "";
      const pastorReference = typeof body.pastor_reference === "string" ? body.pastor_reference.trim().slice(0, 140) : "";
      const studentType = body.student_type === "auditor" ? "auditor" : "regular";
      const desiredYearLevel = Math.min(Math.max(parseInt(String(body.desired_year_level || "1"), 10) || 1, 1), 6);
      const motivation = typeof body.motivation === "string" ? body.motivation.trim().slice(0, 1200) : "";
      const termsAccepted = body.terms_accepted === true;
      const signatureData = typeof body.signature_data === "string" ? body.signature_data.trim() : "";

      if (fullName.length < 3) {
        return res.status(400).json({ error: "Ingresa tu nombre completo (mínimo 3 caracteres)." });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Ingresa un correo electrónico válido." });
      }
      if (phone.length < 6) {
        return res.status(400).json({ error: "Ingresa un teléfono o WhatsApp de contacto." });
      }
      if (motivation.length < 10) {
        return res.status(400).json({ error: "Cuéntanos brevemente tu motivación o llamado para estudiar." });
      }
      const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
      if (!termsAccepted) {
        return res.status(400).json({
          error: `Debes aceptar las cláusulas académicas y arancelarias ($${instSettings.enrollment_fee_clp.toLocaleString("es-CL")} matrícula / $${instSettings.monthly_fee_clp.toLocaleString("es-CL")} mensualidad).`
        });
      }
      if (!isValidAdmissionSignature(signatureData)) {
        return res.status(400).json({ error: "Debes registrar tu firma electrónica válida para enviar la postulación." });
      }

      if (!getSupabaseUrl() || (!hasSupabaseAdminConfig() && !getSupabaseAnonKey())) {
        return res.status(503).json({
          error: "El sistema de postulación en línea aún no tiene configurada la conexión a base de datos."
        });
      }

      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAnonServerClient();
      const nowIso = new Date().toISOString();
      const trackingCode = `SBL-${instSettings.academic_year || new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      const fullPayload: Record<string, any> = {
        tracking_code: trackingCode,
        full_name: fullName,
        email,
        phone,
        rut: rut || null,
        city: city || null,
        church_name: churchName || null,
        pastor_reference: pastorReference || null,
        student_type: studentType,
        desired_year_level: desiredYearLevel,
        motivation,
        signature_data: signatureData,
        signed_at: nowIso,
        terms_accepted: true,
        terms_accepted_at: nowIso,
        enrollment_fee_clp: studentType === "auditor" ? 0 : instSettings.enrollment_fee_clp,
        monthly_fee_clp: studentType === "auditor" ? 0 : instSettings.monthly_fee_clp,
        academic_approved: false,
        enrollment_paid: false,
        status: "pending"
      };

      const legacyPayload: Record<string, any> = {
        full_name: fullName,
        email,
        phone,
        rut: rut || null,
        city: city || null,
        church_name: churchName || null,
        pastor_reference: pastorReference || null,
        student_type: studentType,
        desired_year_level: desiredYearLevel,
        motivation,
        status: "pending"
      };

      let schemaWarning: string | undefined;
      let { error } = await client.from("admissions_applications").insert([fullPayload]);

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any).code || "");
        if (msg.includes("admissions_applications") && msg.includes("does not exist")) {
          return res.status(503).json({
            error: "Falta ejecutar la migración de postulaciones en Supabase. Contáctanos por WhatsApp o correo mientras se activa."
          });
        }
        if (code === "PGRST204" || code === "42703" || msg.includes("column")) {
          const retry = await client.from("admissions_applications").insert([legacyPayload]);
          if (retry.error) throw retry.error;
          schemaWarning = "Tu postulación fue registrada, pero falta aplicar el script SQL de Admisión V2 para guardar la firma y seguimiento automático.";
        } else {
          throw error;
        }
      }

      res.status(201).json({
        success: true,
        tracking_code: schemaWarning ? null : trackingCode,
        schemaWarning,
        message: "Tu postulación fue recibida correctamente. Secretaría Académica revisará tus antecedentes."
      });
    } catch (error: any) {
      console.error("Error recibiendo postulación:", error);
      res.status(500).json({ error: error?.message || "No se pudo registrar la postulación." });
    }
  });

  const ADMISSION_CORRECTION_MARKER = "[CORRECCION_SOLICITADA]";
  const ADMISSION_RESUBMITTED_MARKER = "[CORRECCION_ENVIADA]";

  function normalizeAdmissionRecord<T extends Record<string, any>>(row: T): T {
    if (!row) return row;
    const rawNotes = typeof row.admin_notes === "string" ? row.admin_notes : "";
    let normalizedStatus = row.status;
    let cleanNotes = rawNotes;
    let correctionSubmittedAt = row.correction_submitted_at || null;

    if (rawNotes.startsWith(ADMISSION_CORRECTION_MARKER)) {
      normalizedStatus = "needs_correction";
      cleanNotes = rawNotes.slice(ADMISSION_CORRECTION_MARKER.length).trim();
    } else if (rawNotes.startsWith(ADMISSION_RESUBMITTED_MARKER)) {
      const rest = rawNotes.slice(ADMISSION_RESUBMITTED_MARKER.length).trim();
      const dateMatch = rest.match(/^\[([^\]]+)\]\s*(.*)$/s);
      if (dateMatch) {
        if (!correctionSubmittedAt) correctionSubmittedAt = dateMatch[1];
        cleanNotes = dateMatch[2].trim();
      } else {
        cleanNotes = rest;
      }
    }

    return {
      ...row,
      status: normalizedStatus,
      admin_notes: cleanNotes || null,
      correction_submitted_at: correctionSubmittedAt,
    };
  }

  app.post("/api/admissions/lookup", admissionsLimiter, async (req, res) => {
    try {
      const trackingCode = typeof req.body?.tracking_code === "string"
        ? req.body.tracking_code.trim().toUpperCase().slice(0, 32)
        : "";
      const email = typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase().slice(0, 160)
        : "";

      if (!/^SBL-\d{4}-[A-F0-9]{6}$/.test(trackingCode)) {
        return res.status(400).json({ error: "Formato de código de postulación inválido (ejemplo: SBL-2026-A1B2C3)." });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Ingresa el correo electrónico con el que postulaste." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "La consulta pública en línea requiere configurar SUPABASE_SERVICE_ROLE_KEY en el servidor."
        });
      }

      const supabaseAdmin = getSupabaseAdmin();
      const extendedSelect =
        "id, tracking_code, full_name, email, phone, rut, city, church_name, pastor_reference, student_type, desired_year_level, motivation, status, admin_notes, correction_requested_at, correction_submitted_at, academic_approved, academic_approved_at, enrollment_paid, enrollment_paid_at, enrollment_payment_ref, enrollment_fee_clp, monthly_fee_clp, terms_accepted, terms_accepted_at, signature_data, signed_at, created_user_id, created_at";
      const baseSelect =
        "id, tracking_code, full_name, email, phone, rut, city, church_name, pastor_reference, student_type, desired_year_level, motivation, status, admin_notes, academic_approved, academic_approved_at, enrollment_paid, enrollment_paid_at, enrollment_payment_ref, enrollment_fee_clp, monthly_fee_clp, terms_accepted, terms_accepted_at, signature_data, signed_at, created_user_id, created_at";

      let { data: appRow, error } = await supabaseAdmin
        .from("admissions_applications")
        .select(extendedSelect)
        .eq("tracking_code", trackingCode)
        .maybeSingle();

      if (error && extractMissingColumnName(error)) {
        const retry = await supabaseAdmin
          .from("admissions_applications")
          .select(baseSelect)
          .eq("tracking_code", trackingCode)
          .maybeSingle();
        appRow = retry.data as any;
        error = retry.error;
      }

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (msg.includes("tracking_code") || msg.includes("column")) {
          return res.status(503).json({
            error: "Falta ejecutar la actualización SQL de Admisión V2 en Supabase."
          });
        }
        throw error;
      }

      if (!appRow || String(appRow.email || "").trim().toLowerCase() !== email) {
        return res.status(404).json({
          error: "No encontramos una postulación que coincida con ese código y correo electrónico."
        });
      }

      res.json({
        success: true,
        application: normalizeAdmissionRecord(appRow)
      });
    } catch (error: any) {
      console.error("Error consultando postulación:", error);
      res.status(500).json({ error: error?.message || "No se pudo consultar el estado de la postulación." });
    }
  });

  app.post("/api/admissions/correct", admissionsLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const trackingCode = typeof body.tracking_code === "string"
        ? body.tracking_code.trim().toUpperCase().slice(0, 32)
        : "";
      const email = typeof body.email === "string"
        ? body.email.trim().toLowerCase().slice(0, 160)
        : "";

      if (!/^SBL-\d{4}-[A-F0-9]{6}$/.test(trackingCode)) {
        return res.status(400).json({ error: "Código de postulación inválido." });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Correo electrónico inválido." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "La corrección en línea requiere configurar SUPABASE_SERVICE_ROLE_KEY en el servidor."
        });
      }

      const supabaseAdmin = getSupabaseAdmin();
      const { data: currentRaw, error: fetchErr } = await supabaseAdmin
        .from("admissions_applications")
        .select("*")
        .eq("tracking_code", trackingCode)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!currentRaw || String(currentRaw.email || "").trim().toLowerCase() !== email) {
        return res.status(404).json({ error: "No encontramos una postulación que coincida con ese código y correo." });
      }

      const currentNormalized = normalizeAdmissionRecord(currentRaw);
      if (currentNormalized.status !== "needs_correction") {
        return res.status(400).json({
          error: "Esta postulación no se encuentra actualmente en estado Pendiente de corrección."
        });
      }
      if (currentRaw.created_user_id) {
        return res.status(400).json({ error: "Esta postulación ya fue matriculada y tiene usuario activo." });
      }

      const fullName = typeof body.full_name === "string" ? body.full_name.trim().slice(0, 140) : "";
      const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : "";
      const rut = typeof body.rut === "string" ? body.rut.trim().slice(0, 30) : "";
      const city = typeof body.city === "string" ? body.city.trim().slice(0, 80) : "";
      const churchName = typeof body.church_name === "string" ? body.church_name.trim().slice(0, 140) : "";
      const pastorReference = typeof body.pastor_reference === "string" ? body.pastor_reference.trim().slice(0, 140) : "";
      const studentType = body.student_type === "auditor" ? "auditor" : "regular";
      const desiredYearLevel = Math.min(Math.max(parseInt(String(body.desired_year_level || currentRaw.desired_year_level || "1"), 10) || 1, 1), 6);
      const motivation = typeof body.motivation === "string" ? body.motivation.trim().slice(0, 1200) : "";

      if (fullName.length < 3) {
        return res.status(400).json({ error: "Ingresa tu nombre completo (mínimo 3 caracteres)." });
      }
      if (phone.length < 6) {
        return res.status(400).json({ error: "Ingresa un teléfono o WhatsApp válido." });
      }
      if (motivation.length < 10) {
        return res.status(400).json({ error: "Ingresa tu motivación o llamado para estudiar (mínimo 10 caracteres)." });
      }

      const nowIso = new Date().toISOString();
      const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
      const previousCleanNote = currentNormalized.admin_notes ? `Observación previa: ${currentNormalized.admin_notes}` : "";

      const updateWithTimestamps: Record<string, any> = {
        full_name: fullName,
        phone,
        rut: rut || null,
        city: city || null,
        church_name: churchName || null,
        pastor_reference: pastorReference || null,
        student_type: studentType,
        desired_year_level: desiredYearLevel,
        motivation,
        enrollment_fee_clp: studentType === "auditor" ? 0 : instSettings.enrollment_fee_clp,
        monthly_fee_clp: studentType === "auditor" ? 0 : instSettings.monthly_fee_clp,
        status: "pending",
        correction_submitted_at: nowIso,
        admin_notes: previousCleanNote || null,
        updated_at: nowIso,
      };

      let { data: updated, error: updateErr } = await supabaseAdmin
        .from("admissions_applications")
        .update(updateWithTimestamps)
        .eq("id", currentRaw.id)
        .select()
        .maybeSingle();

      if (updateErr && extractMissingColumnName(updateErr)) {
        const fallbackUpdate = { ...updateWithTimestamps };
        delete fallbackUpdate.correction_submitted_at;
        fallbackUpdate.admin_notes = `${ADMISSION_RESUBMITTED_MARKER} [${nowIso}] ${previousCleanNote}`.trim();
        const retry = await supabaseAdmin
          .from("admissions_applications")
          .update(fallbackUpdate)
          .eq("id", currentRaw.id)
          .select()
          .maybeSingle();
        updated = retry.data;
        updateErr = retry.error;
      }

      if (updateErr) throw updateErr;

      res.json({
        success: true,
        application: normalizeAdmissionRecord(updated),
        message: "Tus datos corregidos fueron enviados. Administración revisará nuevamente tu postulación."
      });
    } catch (error: any) {
      console.error("Error enviando corrección de postulación:", error);
      res.status(500).json({ error: error?.message || "No se pudo guardar la corrección de la postulación." });
    }
  });

  app.get("/api/admin/admissions", requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data, error } = await client
        .from("admissions_applications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(250);

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (msg.includes("admissions_applications") || msg.includes("does not exist")) {
          return res.status(200).json({ applications: [], migrationPending: true });
        }
        throw error;
      }

      res.json({ applications: (data || []).map((row: any) => normalizeAdmissionRecord(row)), migrationPending: false });
    } catch (error: any) {
      console.error("Error listando postulantes:", error);
      res.status(500).json({ error: error?.message || "No se pudo cargar la bandeja de postulantes." });
    }
  });

  app.patch("/api/admin/admissions/:applicationId/stage", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const applicationId = String(Array.isArray(req.params.applicationId) ? req.params.applicationId[0] : req.params.applicationId || "");
      if (!UUID_REGEX.test(applicationId)) {
        return res.status(400).json({ error: "Identificador de postulación inválido." });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: currentRaw, error: fetchErr } = await client
        .from("admissions_applications")
        .select("*")
        .eq("id", applicationId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!currentRaw) {
        return res.status(404).json({ error: "Postulación no encontrada." });
      }
      const current = normalizeAdmissionRecord(currentRaw);

      const body = req.body || {};
      const nowIso = new Date().toISOString();

      const nextAcademicApproved =
        typeof body.academic_approved === "boolean"
          ? body.academic_approved
          : Boolean(current.academic_approved);
      const nextEnrollmentPaid =
        typeof body.enrollment_paid === "boolean"
          ? body.enrollment_paid
          : Boolean(current.enrollment_paid);
      const paymentRef =
        typeof body.enrollment_payment_ref === "string"
          ? body.enrollment_payment_ref.trim().slice(0, 120)
          : current.enrollment_payment_ref || null;
      const adminNotes =
        typeof body.admin_notes === "string"
          ? body.admin_notes.trim().slice(0, 1000)
          : current.admin_notes || null;

      let nextStatus: "pending" | "in_review" | "needs_correction" | "approved" | "rejected";
      if (body.status === "rejected") {
        nextStatus = "rejected";
      } else if (body.status === "needs_correction") {
        if (!adminNotes || adminNotes.length < 5) {
          return res.status(400).json({
            error: "Indica claramente al postulante qué dato falta o necesita corrección."
          });
        }
        nextStatus = "needs_correction";
      } else if (nextAcademicApproved && nextEnrollmentPaid) {
        nextStatus = "approved";
      } else if (nextAcademicApproved || nextEnrollmentPaid || body.status === "in_review") {
        nextStatus = "in_review";
      } else {
        nextStatus = "pending";
      }

      const finalAcademicApproved = nextStatus === "rejected" || nextStatus === "needs_correction" ? false : nextAcademicApproved;
      const updatePayload: Record<string, any> = {
        academic_approved: finalAcademicApproved,
        academic_approved_at: finalAcademicApproved ? (current.academic_approved_at || nowIso) : null,
        academic_approved_by: finalAcademicApproved ? (current.academic_approved_by || req.authUser?.id || null) : null,
        enrollment_paid: nextEnrollmentPaid,
        enrollment_paid_at: nextEnrollmentPaid ? (current.enrollment_paid_at || nowIso) : null,
        enrollment_payment_ref: paymentRef || null,
        admin_notes: adminNotes,
        status: nextStatus,
        reviewed_by: req.authUser?.id || null,
        reviewed_at: nowIso,
        updated_at: nowIso
      };
      if (nextStatus === "needs_correction") {
        updatePayload.correction_requested_at = nowIso;
      }

      let { data, error } = await client
        .from("admissions_applications")
        .update(updatePayload)
        .eq("id", applicationId)
        .select()
        .maybeSingle();

      // Tolerancia si falta la columna correction_requested_at o el CHECK constraint aún no incluye 'needs_correction'
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any).code || "");
        if (extractMissingColumnName(error) || code === "23514" || msg.includes("status_check")) {
          const fallbackPayload = { ...updatePayload };
          delete fallbackPayload.correction_requested_at;
          if (nextStatus === "needs_correction") {
            fallbackPayload.status = "pending";
            fallbackPayload.admin_notes = `${ADMISSION_CORRECTION_MARKER} ${adminNotes || ""}`.trim();
          }
          const retry = await client
            .from("admissions_applications")
            .update(fallbackPayload)
            .eq("id", applicationId)
            .select()
            .maybeSingle();
          data = retry.data;
          error = retry.error;
        }
      }

      if (error) throw error;
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "admissions",
        action: "admission_stage_updated",
        entity_type: "admission_application",
        entity_id: applicationId,
        target_label: current.full_name || current.email || applicationId,
        summary: `Etapa de postulación de ${current.full_name || applicationId} actualizada a "${nextStatus}" (Acad: ${finalAcademicApproved ? "Sí" : "No"}, Matrícula: ${nextEnrollmentPaid ? "Pagada" : "Pendiente"}).`,
        details: {
          previous_status: current.status,
          next_status: nextStatus,
          academic_approved: finalAcademicApproved,
          enrollment_paid: nextEnrollmentPaid,
          tracking_code: current.tracking_code || null,
        },
      });
      res.json({ success: true, application: normalizeAdmissionRecord(data) });
    } catch (error: any) {
      console.error("Error actualizando etapa de postulación:", error);
      res.status(500).json({ error: error?.message || "No se pudo actualizar la etapa de postulación." });
    }
  });

  app.patch("/api/admin/admissions/:applicationId/status", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const applicationId = String(Array.isArray(req.params.applicationId) ? req.params.applicationId[0] : req.params.applicationId || "");
      if (!UUID_REGEX.test(applicationId)) {
        return res.status(400).json({ error: "Identificador de postulación inválido." });
      }

      const { status, admin_notes } = req.body || {};
      if (!["pending", "in_review", "needs_correction", "approved", "rejected"].includes(String(status || ""))) {
        return res.status(400).json({ error: "Estado de postulación no válido." });
      }

      const cleanNotes = typeof admin_notes === "string" ? admin_notes.trim().slice(0, 1000) : null;
      if (status === "needs_correction" && (!cleanNotes || cleanNotes.length < 5)) {
        return res.status(400).json({
          error: "Indica claramente qué información falta o debe corregir el postulante."
        });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const nowIso = new Date().toISOString();

      const updateFields: Record<string, any> = {
        status,
        admin_notes: cleanNotes,
        reviewed_by: req.authUser?.id || null,
        reviewed_at: nowIso,
        updated_at: nowIso
      };
      if (status === "rejected" || status === "needs_correction") {
        updateFields.academic_approved = false;
      }
      if (status === "needs_correction") {
        updateFields.correction_requested_at = nowIso;
      }

      let { data, error } = await client
        .from("admissions_applications")
        .update(updateFields)
        .eq("id", applicationId)
        .select()
        .maybeSingle();

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any).code || "");
        if (extractMissingColumnName(error) || code === "23514" || msg.includes("status_check")) {
          const fallbackFields = { ...updateFields };
          delete fallbackFields.correction_requested_at;
          if (status === "needs_correction") {
            fallbackFields.status = "pending";
            fallbackFields.admin_notes = `${ADMISSION_CORRECTION_MARKER} ${cleanNotes || ""}`.trim();
          }
          const retry = await client
            .from("admissions_applications")
            .update(fallbackFields)
            .eq("id", applicationId)
            .select()
            .maybeSingle();
          data = retry.data;
          error = retry.error;
        }
      }

      if (error) throw error;
      if (!data) {
        return res.status(404).json({ error: "Postulación no encontrada." });
      }

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "admissions",
        action: "admission_status_updated",
        entity_type: "admission_application",
        entity_id: applicationId,
        target_label: (data as any).full_name || (data as any).email || applicationId,
        summary: `Estado de postulación de ${(data as any).full_name || applicationId} cambiado a "${status}".`,
        details: { status, admin_notes: cleanNotes },
      });

      res.json({ success: true, application: normalizeAdmissionRecord(data) });
    } catch (error: any) {
      console.error("Error actualizando postulación:", error);
      res.status(500).json({ error: error?.message || "No se pudo actualizar la postulación." });
    }
  });

  app.post("/api/admin/admissions/:applicationId/approve", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    let createdAuthUserId: string | null = null;
    try {
      const applicationId = String(Array.isArray(req.params.applicationId) ? req.params.applicationId[0] : req.params.applicationId || "");
      if (!UUID_REGEX.test(applicationId)) {
        return res.status(400).json({ error: "Identificador de postulación inválido." });
      }

      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets para crear cuentas automáticamente."
        });
      }

      const supabaseAdmin = getSupabaseAdmin();
      const { data: appRowRaw, error: fetchErr } = await supabaseAdmin
        .from("admissions_applications")
        .select("*")
        .eq("id", applicationId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!appRowRaw) {
        return res.status(404).json({ error: "Postulación no encontrada." });
      }
      const appRow = normalizeAdmissionRecord(appRowRaw);
      if (appRow.created_user_id) {
        return res.status(400).json({ error: "Esta postulación ya tiene una cuenta vinculada en el portal." });
      }

      const body = req.body || {};
      const finalAcademicApproved =
        typeof body.academic_approved === "boolean"
          ? body.academic_approved
          : Boolean(appRow.academic_approved);
      const finalEnrollmentPaid =
        typeof body.enrollment_paid === "boolean"
          ? body.enrollment_paid
          : Boolean(appRow.enrollment_paid);

      if (!finalAcademicApproved || !finalEnrollmentPaid) {
        return res.status(400).json({
          error: "La aprobación requiere completar ambas etapas: revisión administrativa aprobada y pago de matrícula confirmado."
        });
      }

      const manualPassword = typeof body.password === "string" ? body.password.trim() : "";
      if (manualPassword && manualPassword.length < 6) {
        return res.status(400).json({ error: "La contraseña inicial debe tener al menos 6 caracteres." });
      }
      const generatedPassword = manualPassword || `Sbl.${crypto.randomBytes(5).toString("hex")}`;
      const chosenYear = Math.min(Math.max(parseInt(String(body.year_level || appRow.desired_year_level || 1), 10) || 1, 1), 6);
      const chosenType = body.student_type === "auditor" || (body.student_type === undefined && appRow.student_type === "auditor")
        ? "auditor"
        : "regular";
      const admissionYear = parseInt(String(body.admission_year || new Date().getFullYear()), 10) || new Date().getFullYear();
      const todayIso = new Date().toISOString().split("T")[0];
      const nowIso = new Date().toISOString();
      const billingStart = typeof body.billing_start_date === "string" && body.billing_start_date.trim()
        ? body.billing_start_date.trim()
        : (chosenType === "regular" ? todayIso : null);
      const adminNotes = typeof body.admin_notes === "string" ? body.admin_notes.trim().slice(0, 1000) : appRow.admin_notes;

      const normalizedEmail = String(appRow.email || "").trim().toLowerCase();
      const normalizedName = String(appRow.full_name || "").trim();

      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password: generatedPassword,
        email_confirm: true,
        user_metadata: {
          full_name: normalizedName,
          phone: appRow.phone || "",
          city: appRow.city || "",
          church_name: appRow.church_name || "",
          pastor_reference: appRow.pastor_reference || "",
        }
      });

      if (authError || !authData?.user) {
        return res.status(400).json({ error: authError?.message || "No se pudo crear la cuenta en Supabase Auth." });
      }
      createdAuthUserId = authData.user.id;

      const noteParts = [
        appRow.church_name ? `Iglesia: ${appRow.church_name}` : "",
        appRow.pastor_reference ? `Ref. Pastoral: ${appRow.pastor_reference}` : "",
        appRow.city ? `Ciudad: ${appRow.city}` : "",
        appRow.tracking_code ? `Postulación: ${appRow.tracking_code}` : "",
        adminNotes || ""
      ].filter(Boolean);

      const profileData: Record<string, any> = {
        id: createdAuthUserId,
        full_name: normalizedName,
        role: "student",
        email: normalizedEmail,
        rut: appRow.rut || null,
        phone: appRow.phone || null,
        city: appRow.city || null,
        church_name: appRow.church_name || null,
        pastor_reference: appRow.pastor_reference || null,
        year_level: chosenYear,
        current_group_level: chosenYear,
        current_module_index: 0,
        student_type: chosenType,
        admission_year: admissionYear,
        admission_date: todayIso,
        billing_start_date: billingStart,
        curriculum_round: 1,
        academic_status: "active",
        curriculum_plan_version: "PLAN_6_YEARS",
        academic_notes: noteParts.join(" · ") || null
      };

      const { error: profileError } = await mutateProfileWithFallback(supabaseAdmin, "insert", profileData);
      if (profileError) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
        throw profileError;
      }

      // Registrar Matrícula pagada en tabla payments para alumnos regulares
      if (chosenType === "regular" && finalEnrollmentPaid) {
        const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
        const feeAmount = Number(appRow.enrollment_fee_clp) || instSettings.enrollment_fee_clp;
        const matriculaItem = `Matrícula ${admissionYear}`;
        const paymentPayloads = [
          {
            user_id: createdAuthUserId,
            item_name: matriculaItem,
            amount: feeAmount,
            category: "Matrícula",
            academic_year: admissionYear,
            payment_kind: "enrollment",
            status: "paid",
            updated_at: nowIso
          },
          {
            user_id: createdAuthUserId,
            item_name: matriculaItem,
            amount: feeAmount,
            category: "Matrícula",
            status: "paid",
            updated_at: nowIso
          },
          {
            user_id: createdAuthUserId,
            item_name: matriculaItem,
            status: "paid",
            updated_at: nowIso
          }
        ];

        for (const payload of paymentPayloads) {
          const { error: payErr } = await supabaseAdmin.from("payments").insert([payload]);
          if (!payErr) break;
          const msg = String(payErr.message || "").toLowerCase();
          if (!msg.includes("column")) break;
        }
      }

      const appUpdateFull: Record<string, any> = {
        status: "approved",
        academic_approved: true,
        academic_approved_at: appRow.academic_approved_at || nowIso,
        academic_approved_by: appRow.academic_approved_by || req.authUser?.id || null,
        enrollment_paid: true,
        enrollment_paid_at: appRow.enrollment_paid_at || nowIso,
        admin_notes: adminNotes || null,
        created_user_id: createdAuthUserId,
        reviewed_by: req.authUser?.id || null,
        reviewed_at: nowIso,
        updated_at: nowIso
      };

      let { data: updatedApp, error: updateAppErr } = await supabaseAdmin
        .from("admissions_applications")
        .update(appUpdateFull)
        .eq("id", applicationId)
        .select()
        .maybeSingle();

      if (updateAppErr && String(updateAppErr.message || "").toLowerCase().includes("column")) {
        const fallbackUpdate = await supabaseAdmin
          .from("admissions_applications")
          .update({
            status: "approved",
            admin_notes: adminNotes || null,
            created_user_id: createdAuthUserId,
            reviewed_by: req.authUser?.id || null,
            reviewed_at: nowIso,
            updated_at: nowIso
          })
          .eq("id", applicationId)
          .select()
          .maybeSingle();
        updatedApp = fallbackUpdate.data;
        updateAppErr = fallbackUpdate.error;
      }

      if (updateAppErr) throw updateAppErr;

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "admissions",
        action: "admission_approved",
        entity_type: "admission_application",
        entity_id: applicationId,
        target_user_id: createdAuthUserId,
        target_label: normalizedName,
        summary: `Postulación de "${normalizedName}" (${normalizedEmail}) aprobada y cuenta de alumno creada en ${chosenYear}° Año (${chosenType}).`,
        details: {
          tracking_code: appRow.tracking_code || null,
          year_level: chosenYear,
          student_type: chosenType,
          admission_year: admissionYear,
          enrollment_paid: finalEnrollmentPaid,
        },
      });

      res.json({
        success: true,
        application: normalizeAdmissionRecord(updatedApp),
        credentials: {
          userId: createdAuthUserId,
          email: normalizedEmail,
          tempPassword: generatedPassword
        }
      });
    } catch (error: any) {
      console.error("Error aprobando postulación:", error);
      res.status(500).json({ error: error?.message || "Error interno al aprobar postulante." });
    }
  });

  // --- MÓDULO DE CONVALIDACIONES DE RAMOS (GESTIONADO POR ADMINISTRACIÓN) ---
  const OFFICIAL_CURRICULUM_CATALOG = [
    { code: "Y1-M1", name: "Teología Sistemática", nominal_year: 1, module_order: 1 },
    { code: "Y1-M2", name: "Hermenéutica", nominal_year: 1, module_order: 2 },
    { code: "Y1-M3", name: "Pentateuco", nominal_year: 1, module_order: 3 },
    { code: "Y1-M4", name: "Homilética", nominal_year: 1, module_order: 4 },
    { code: "Y2-M1", name: "Liderazgo Espiritual", nominal_year: 2, module_order: 1 },
    { code: "Y2-M2", name: "Libros Históricos", nominal_year: 2, module_order: 2 },
    { code: "Y2-M3", name: "Evangelios Sinópticos", nominal_year: 2, module_order: 3 },
    { code: "Y2-M4", name: "Ética Cristiana", nominal_year: 2, module_order: 4 },
    { code: "Y3-M1", name: "Teología Juanina", nominal_year: 3, module_order: 1 },
    { code: "Y3-M2", name: "Hechos", nominal_year: 3, module_order: 2 },
    { code: "Y3-M3", name: "Libros Poéticos", nominal_year: 3, module_order: 3 },
    { code: "Y3-M4", name: "Romanos y Gálatas", nominal_year: 3, module_order: 4 },
    { code: "Y4-M1", name: "1° y 2° Corintios", nominal_year: 4, module_order: 1 },
    { code: "Y4-M2", name: "Libros Proféticos", nominal_year: 4, module_order: 2 },
    { code: "Y4-M3", name: "Epístolas Paulinas I", nominal_year: 4, module_order: 3 },
    { code: "Y4-M4", name: "Religiones Comparadas", nominal_year: 4, module_order: 4 },
    { code: "Y5-M1", name: "Epístolas Paulinas II", nominal_year: 5, module_order: 1 },
    { code: "Y5-M2", name: "Dinámicas de Grupos Pequeños", nominal_year: 5, module_order: 2 },
    { code: "Y5-M3", name: "Apocalipsis y Daniel", nominal_year: 5, module_order: 3 },
    { code: "Y5-M4", name: "Epístolas Universales", nominal_year: 5, module_order: 4 },
    { code: "Y6-M1", name: "Homilética II", nominal_year: 6, module_order: 1 },
    { code: "Y6-M2", name: "Historia de la Iglesia", nominal_year: 6, module_order: 2 },
    { code: "Y6-M3", name: "Hermenéutica II", nominal_year: 6, module_order: 3 },
    { code: "Y6-M4", name: "Apologética", nominal_year: 6, module_order: 4 },
  ] as const;

  const VALIDATION_NOTE_PREFIX = "[CONVALIDACIÓN]";

  function parseValidationSummaryFromNotes(rawNotes: string | null | undefined) {
    const clean = typeof rawNotes === "string" ? rawNotes.trim() : "";
    const parts = clean.startsWith(VALIDATION_NOTE_PREFIX)
      ? clean.slice(VALIDATION_NOTE_PREFIX.length).split("·").map((s) => s.trim())
      : [];
    let sourceInstitution = "Institución externa acreditada";
    let sourceSubject = "Asignatura equivalente";
    let documentRef: string | null = null;
    let extraNote: string | null = clean || null;

    for (const part of parts) {
      if (part.startsWith("Institución:")) sourceInstitution = part.slice("Institución:".length).trim();
      else if (part.startsWith("Ramo origen:")) sourceSubject = part.slice("Ramo origen:".length).trim();
      else if (part.startsWith("Respaldo:")) documentRef = part.slice("Respaldo:".length).trim() || null;
      else if (part.startsWith("Obs:")) extraNote = part.slice("Obs:".length).trim() || null;
    }

    return { sourceInstitution, sourceSubject, documentRef, extraNote };
  }

  async function ensureCurriculumModulesSeeded(client: any): Promise<Record<string, { id: string; code: string; name: string; nominal_year: number }>> {
    const mapByCode: Record<string, { id: string; code: string; name: string; nominal_year: number }> = {};
    const { data: existing, error } = await client
      .from("curriculum_modules")
      .select("id, code, name, nominal_year")
      .order("nominal_year", { ascending: true });

    if (error) {
      throw error;
    }

    for (const row of existing || []) {
      mapByCode[row.code] = row;
    }

    const missing = OFFICIAL_CURRICULUM_CATALOG.filter((m) => !mapByCode[m.code]);
    if (missing.length > 0) {
      const { data: inserted, error: insErr } = await client
        .from("curriculum_modules")
        .upsert(
          missing.map((m) => ({
            code: m.code,
            name: m.name,
            nominal_year: m.nominal_year,
            module_order: m.module_order,
            active: true,
          })),
          { onConflict: "code" }
        )
        .select("id, code, name, nominal_year");

      if (!insErr && inserted) {
        for (const row of inserted) {
          mapByCode[row.code] = row;
        }
      }
    }
    return mapByCode;
  }

  app.get("/api/my/validations", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: cvRows, error: cvErr } = await client
        .from("course_validations")
        .select("*")
        .eq("user_id", userId)
        .order("nominal_year", { ascending: true });

      if (!cvErr && Array.isArray(cvRows)) {
        return res.json({ validations: cvRows });
      }

      // Fallback desde student_module_progress si aún no existe la tabla dedicada
      const { data: progressRows, error: progErr } = await client
        .from("student_module_progress")
        .select("*, module:curriculum_modules(code, name, nominal_year)")
        .eq("user_id", userId)
        .eq("status", "validated");

      if (progErr) {
        return res.json({ validations: [] });
      }

      const mapped = (progressRows || []).map((row: any) => {
        const parsed = parseValidationSummaryFromNotes(row.notes);
        return {
          id: row.id || `${row.user_id}-${row.module_id}`,
          user_id: row.user_id,
          module_code: row.module?.code || "",
          module_name: row.module?.name || "",
          nominal_year: Number(row.module?.nominal_year || 1),
          source_institution: parsed.sourceInstitution,
          source_subject: parsed.sourceSubject,
          document_ref: parsed.documentRef,
          grade: row.grade !== null && row.grade !== undefined ? Number(row.grade) : null,
          academic_cycle: row.academic_cycle || null,
          validated_at: row.completed_at || (row.updated_at ? String(row.updated_at).split("T")[0] : new Date().toISOString().split("T")[0]),
          notes: parsed.extraNote,
        };
      });

      res.json({ validations: mapped });
    } catch (error: any) {
      console.error("Error obteniendo convalidaciones propias:", error);
      res.status(500).json({ error: error?.message || "No se pudieron cargar tus convalidaciones." });
    }
  });

  app.get("/api/admin/validations", requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const studentIdFilter = typeof req.query.studentId === "string" && UUID_REGEX.test(req.query.studentId.trim())
        ? req.query.studentId.trim()
        : null;

      let cvQuery = client
        .from("course_validations")
        .select("*")
        .order("validated_at", { ascending: false });
      if (studentIdFilter) {
        cvQuery = cvQuery.eq("user_id", studentIdFilter);
      }

      const { data: cvRows, error: cvErr } = await cvQuery;
      let progressQuery = client
        .from("student_module_progress")
        .select("*, module:curriculum_modules(code, name, nominal_year)")
        .eq("status", "validated")
        .order("updated_at", { ascending: false });
      if (studentIdFilter) {
        progressQuery = progressQuery.eq("user_id", studentIdFilter);
      }
      const { data: progRows, error: progErr } = await progressQuery;

      const combinedMap = new Map<string, any>();

      if (!progErr && Array.isArray(progRows)) {
        for (const row of progRows) {
          const code = row.module?.code || "";
          if (!code) continue;
          const parsed = parseValidationSummaryFromNotes(row.notes);
          combinedMap.set(`${row.user_id}::${code}`, {
            id: row.id || `${row.user_id}-${code}`,
            user_id: row.user_id,
            module_code: code,
            module_name: row.module?.name || "",
            nominal_year: Number(row.module?.nominal_year || 1),
            source_institution: parsed.sourceInstitution,
            source_subject: parsed.sourceSubject,
            document_ref: parsed.documentRef,
            grade: row.grade !== null && row.grade !== undefined ? Number(row.grade) : null,
            academic_cycle: row.academic_cycle || null,
            validated_at: row.completed_at || (row.updated_at ? String(row.updated_at).split("T")[0] : new Date().toISOString().split("T")[0]),
            notes: parsed.extraNote,
            created_at: row.created_at,
          });
        }
      }

      if (!cvErr && Array.isArray(cvRows)) {
        for (const row of cvRows) {
          combinedMap.set(`${row.user_id}::${row.module_code}`, row);
        }
      }

      // Enriquecer con nombres de estudiantes
      const userIds = Array.from(new Set(Array.from(combinedMap.values()).map((r) => r.user_id)));
      let profilesById: Record<string, { full_name: string; email: string }> = {};
      if (userIds.length > 0) {
        const { data: profs } = await client
          .from("profiles")
          .select("id, full_name, email")
          .in("id", userIds);
        for (const p of profs || []) {
          profilesById[p.id] = { full_name: p.full_name, email: p.email };
        }
      }

      const validations = Array.from(combinedMap.values()).map((item) => ({
        ...item,
        student_name: profilesById[item.user_id]?.full_name || "Estudiante",
        student_email: profilesById[item.user_id]?.email || "",
      }));

      res.json({
        validations,
        dedicatedTablePending: Boolean(cvErr),
        trajectoryTablePending: Boolean(progErr),
      });
    } catch (error: any) {
      console.error("Error listando convalidaciones:", error);
      res.status(500).json({ error: error?.message || "No se pudo cargar el registro de convalidaciones." });
    }
  });

  app.post("/api/admin/validations", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const studentId = typeof body.student_id === "string" ? body.student_id.trim() : "";
      const rawModuleCodes: string[] = Array.isArray(body.module_codes)
        ? body.module_codes.map((c: unknown) => String(c || "").trim().toUpperCase()).filter(Boolean)
        : typeof body.module_code === "string" && body.module_code.trim()
          ? [body.module_code.trim().toUpperCase()]
          : [];

      const sourceInstitution = typeof body.source_institution === "string" ? body.source_institution.trim().slice(0, 160) : "";
      const sourceSubject = typeof body.source_subject === "string" ? body.source_subject.trim().slice(0, 160) : "";
      const documentRef = typeof body.document_ref === "string" ? body.document_ref.trim().slice(0, 140) : null;
      const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : null;
      const validatedAt = typeof body.validated_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.validated_at.trim())
        ? body.validated_at.trim()
        : new Date().toISOString().split("T")[0];
      const academicCycle = parseInt(String(body.academic_cycle || validatedAt.slice(0, 4)), 10) || new Date().getFullYear();

      let parsedGrade: number | null = null;
      if (body.grade !== undefined && body.grade !== null && String(body.grade).trim() !== "") {
        const g = Number(body.grade);
        if (!Number.isFinite(g) || g < 4.0 || g > 7.0) {
          return res.status(400).json({
            error: "Si registras una nota homologada, debe estar entre 4.0 y 7.0 (o déjala vacía para convalidar sin nota numérica)."
          });
        }
        parsedGrade = Math.round(g * 10) / 10;
      }

      if (!UUID_REGEX.test(studentId)) {
        return res.status(400).json({ error: "Selecciona un estudiante válido." });
      }
      if (rawModuleCodes.length === 0 || rawModuleCodes.length > 24) {
        return res.status(400).json({ error: "Selecciona al menos un ramo del plan de estudios para convalidar." });
      }
      if (sourceInstitution.length < 2) {
        return res.status(400).json({ error: "Indica la institución o seminario de origen." });
      }
      if (sourceSubject.length < 2) {
        return res.status(400).json({ error: "Indica la asignatura equivalente aprobada en origen." });
      }

      const selectedModules = rawModuleCodes
        .map((code) => OFFICIAL_CURRICULUM_CATALOG.find((m) => m.code === code))
        .filter((m): m is (typeof OFFICIAL_CURRICULUM_CATALOG)[number] => Boolean(m));

      if (selectedModules.length !== rawModuleCodes.length) {
        return res.status(400).json({ error: "Uno o más códigos de módulo no pertenecen al plan oficial." });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: studentProfile, error: stuErr } = await client
        .from("profiles")
        .select("id, full_name, email, role")
        .eq("id", studentId)
        .maybeSingle();

      if (stuErr || !studentProfile) {
        return res.status(404).json({ error: "Estudiante no encontrado." });
      }

      const nowIso = new Date().toISOString();
      const formattedNote = [
        `${VALIDATION_NOTE_PREFIX} Institución: ${sourceInstitution}`,
        `Ramo origen: ${sourceSubject}`,
        documentRef ? `Respaldo: ${documentRef}` : null,
        notes ? `Obs: ${notes}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      // 1. Sincronizar en student_module_progress (refleja inmediatamente en Trayectoria Académica y Malla Curricular)
      let modulesByCode: Record<string, { id: string; code: string; name: string; nominal_year: number }> = {};
      try {
        modulesByCode = await ensureCurriculumModulesSeeded(client);
      } catch {
        // Si curriculum_modules aún no existe, continuar intentando con course_validations
      }

      let syncedProgressCount = 0;
      for (const mod of selectedModules) {
        const dbMod = modulesByCode[mod.code];
        if (!dbMod?.id) continue;
        const { error: progErr } = await client
          .from("student_module_progress")
          .upsert(
            {
              user_id: studentId,
              module_id: dbMod.id,
              status: "validated",
              grade: parsedGrade,
              academic_cycle: academicCycle,
              completed_at: validatedAt,
              teacher_id: req.authUser?.id || null,
              notes: formattedNote,
              updated_at: nowIso,
            },
            { onConflict: "user_id,module_id" }
          );
        if (!progErr) syncedProgressCount++;
      }

      // 2. Guardar en tabla dedicada course_validations (si ya fue migrada)
      let dedicatedSaved = false;
      const cvPayloads = selectedModules.map((mod) => ({
        user_id: studentId,
        module_code: mod.code,
        module_name: mod.name,
        nominal_year: mod.nominal_year,
        source_institution: sourceInstitution,
        source_subject: sourceSubject,
        document_ref: documentRef || null,
        grade: parsedGrade,
        academic_cycle: academicCycle,
        validated_at: validatedAt,
        notes: notes || null,
        validated_by: req.authUser?.id || null,
        validated_by_name: req.authUser?.full_name || "Administración",
        updated_at: nowIso,
      }));

      const { data: cvInserted, error: cvErr } = await client
        .from("course_validations")
        .upsert(cvPayloads, { onConflict: "user_id,module_code" })
        .select();

      if (!cvErr && cvInserted) {
        dedicatedSaved = true;
      }

      if (!dedicatedSaved && syncedProgressCount === 0) {
        return res.status(503).json({
          error: "Falta ejecutar la migración académica en Supabase (tablas student_module_progress / course_validations)."
        });
      }

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "validations",
        action: "course_validation_created",
        entity_type: "course_validation",
        target_user_id: studentId,
        target_label: studentProfile.full_name || studentProfile.email || studentId,
        summary: `Convalidación de ${selectedModules.length} ramo(s) (${selectedModules.map((m) => m.code).join(", ")}) desde "${sourceInstitution}" para ${studentProfile.full_name || "Estudiante"}.`,
        details: {
          module_codes: selectedModules.map((m) => m.code),
          source_institution: sourceInstitution,
          source_subject: sourceSubject,
          grade: parsedGrade,
          academic_cycle: academicCycle,
        },
      });

      res.status(201).json({
        success: true,
        count: selectedModules.length,
        validations: cvInserted || selectedModules.map((mod) => ({
          id: `${studentId}-${mod.code}`,
          user_id: studentId,
          student_name: studentProfile.full_name,
          student_email: studentProfile.email,
          module_code: mod.code,
          module_name: mod.name,
          nominal_year: mod.nominal_year,
          source_institution: sourceInstitution,
          source_subject: sourceSubject,
          document_ref: documentRef,
          grade: parsedGrade,
          academic_cycle: academicCycle,
          validated_at: validatedAt,
          notes,
        })),
      });
    } catch (error: any) {
      console.error("Error registrando convalidación:", error);
      res.status(500).json({ error: error?.message || "No se pudo registrar la convalidación de ramos." });
    }
  });

  app.delete("/api/admin/validations/:studentId/:moduleCode", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const studentId = String(Array.isArray(req.params.studentId) ? req.params.studentId[0] : req.params.studentId || "").trim();
      const moduleCode = String(Array.isArray(req.params.moduleCode) ? req.params.moduleCode[0] : req.params.moduleCode || "").trim().toUpperCase();

      if (!UUID_REGEX.test(studentId) || !/^Y[1-6]-M[1-4]$/.test(moduleCode)) {
        return res.status(400).json({ error: "Parámetros de convalidación inválidos." });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      await client
        .from("course_validations")
        .delete()
        .eq("user_id", studentId)
        .eq("module_code", moduleCode);

      const { data: modRow } = await client
        .from("curriculum_modules")
        .select("id")
        .eq("code", moduleCode)
        .maybeSingle();

      if (modRow?.id) {
        await client
          .from("student_module_progress")
          .delete()
          .eq("user_id", studentId)
          .eq("module_id", modRow.id)
          .eq("status", "validated");
      }

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "validations",
        action: "course_validation_revoked",
        entity_type: "course_validation",
        entity_id: `${studentId}-${moduleCode}`,
        target_user_id: studentId,
        summary: `Convalidación del ramo ${moduleCode} revocada.`,
        details: { student_id: studentId, module_code: moduleCode },
      });

      res.json({ success: true });
    } catch (error: any) {
      console.error("Error revocando convalidación:", error);
      res.status(500).json({ error: error?.message || "No se pudo revertir la convalidación." });
    }
  });

  // --- RUTA PARA OBTENER IDs DE CARPETAS DE DRIVE ---
  app.get("/api/config/drive", requireAuth, (_req, res) => {
    res.json({
      libraryFolderId: process.env.GOOGLE_DRIVE_FOLDER_ID || ''
    });
  });

  // --- RUTA DE LIMPIEZA DE DRIVE (EXCLUSIVA ADMINISTRADOR GENERAL Y MÉTODO POST) ---
  app.get("/api/admin/drive-cleanup", (_req, res) => {
    res.status(405).json({ error: "Método no permitido. Utiliza POST autenticado." });
  });

  app.post("/api/admin/drive-cleanup", strictAdminLimiter, requireAuth, requireGeneralAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);
      const about = await drive.about.get({ fields: "storageQuota, user" });
      
      await drive.files.emptyTrash();

      const files = await drive.files.list({
        q: "'me' in owners and 'root' in parents and trashed = false",
        fields: "files(id, name, size)",
        pageSize: 100
      });

      let totalOrphanedSize = 0;
      let deletedCount = 0;

      if (files.data.files) {
        for (const f of files.data.files) {
          totalOrphanedSize += parseInt(f.size || '0', 10);
          try {
            await drive.files.delete({ fileId: f.id! });
            deletedCount++;
          } catch (delErr) {
            console.error("Error eliminando archivo huérfano:", delErr);
          }
        }
      }

      if (hasSupabaseAdminConfig() && req.authUser?.id) {
        try {
          await getSupabaseAdmin().from("user_activity").insert([{
            user_id: req.authUser.id,
            user_name: req.authUser.full_name || req.authUser.email || "Administrador General",
            activity_type: "report",
            details: `Limpieza de Google Drive ejecutada (${deletedCount} huérfanos eliminados, ${(totalOrphanedSize / 1024 / 1024).toFixed(2)} MB liberados).`,
            created_at: new Date().toISOString(),
          }]);
        } catch {
          // Registro no bloqueante
        }
      }

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "system",
        action: "drive_cleanup_executed",
        entity_type: "google_drive",
        summary: `Limpieza de Google Drive ejecutada (${deletedCount} huérfano(s) eliminado(s), ${(totalOrphanedSize / 1024 / 1024).toFixed(2)} MB liberados).`,
        details: {
          orphaned_found: files.data.files?.length || 0,
          orphaned_deleted: deletedCount,
          freed_mb: (totalOrphanedSize / 1024 / 1024).toFixed(2),
        },
      });

      res.json({
        success: true,
        quota: about.data.storageQuota,
        orphanedFilesFound: files.data.files?.length || 0,
        orphanedFilesDeleted: deletedCount,
        orphanedSizeFreedMB: (totalOrphanedSize / 1024 / 1024).toFixed(2)
      });
    } catch (error: any) {
      console.error("Error en drive-cleanup:", error);
      res.status(500).json({ error: "Error al limpiar almacenamiento de Drive." });
    }
  });

  // --- RUTA DE BIBLIOTECA (GOOGLE DRIVE) ---
  app.get("/api/library", requireAuth, async (req, res) => {
    try {
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
      const requestedFolderId = typeof req.query.folderId === "string" ? req.query.folderId.trim() : "";
      const targetFolderId = requestedFolderId || rootFolderId || "";

      if (!rootFolderId || !process.env.GOOGLE_SERVICE_ACCOUNT_KEY) {
        return res.status(500).json({ 
          error: "Configuración de Google Drive faltante." 
        });
      }

      if (!DRIVE_ID_REGEX.test(targetFolderId)) {
        return res.status(400).json({ error: "Identificador de carpeta inválido." });
      }

      const drive = getDriveClient(["https://www.googleapis.com/auth/drive.readonly"]);

      const insideRoot = await isDriveItemWithinRoot(drive, targetFolderId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Carpeta fuera del repositorio autorizado." });
      }

      const response = await drive.files.list({
        q: `'${targetFolderId}' in parents and trashed = false`,
        fields: "files(id, name, mimeType, size, webViewLink, iconLink, thumbnailLink)",
        orderBy: "folder,name",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });

      res.json({
        files: response.data.files || [],
        currentFolderId: targetFolderId
      });
    } catch (error: any) {
      console.error("Error en Google Drive List:", error);
      res.status(500).json({ error: "Error al conectar con Google Drive." });
    }
  });

  // --- CREAR CARPETA ---
  app.post("/api/library/folder", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const { name, parentId } = req.body || {};
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
      const targetParentId = (typeof parentId === "string" && parentId.trim()) ? parentId.trim() : rootFolderId;

      const folderName = typeof name === "string" ? name.trim().slice(0, 120) : "";
      if (!folderName) {
        return res.status(400).json({ error: "El nombre de la carpeta es obligatorio." });
      }
      if (!rootFolderId || !DRIVE_ID_REGEX.test(targetParentId)) {
        return res.status(400).json({ error: "Carpeta padre inválida o no configurada." });
      }

      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);

      const insideRoot = await isDriveItemWithinRoot(drive, targetParentId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Ubicación fuera de la Biblioteca del Seminario." });
      }

      const folder = await drive.files.create({
        requestBody: {
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
          parents: [targetParentId],
        },
        fields: "id, name",
        supportsAllDrives: true,
      });

      try {
        await drive.permissions.create({
          fileId: folder.data.id!,
          requestBody: {
            role: "reader",
            type: "anyone",
          },
          supportsAllDrives: true,
        });
      } catch (permError) {
        console.warn("No se pudo hacer la carpeta pública:", permError);
      }

      res.json(folder.data);
    } catch (error: any) {
      console.error("Error creando carpeta:", error);
      res.status(500).json({ error: "Error al crear carpeta." });
    }
  });

  // --- SUBIR ARCHIVO ---
  app.post("/api/library/upload", strictAdminLimiter, requireAuth, requireStaff, upload.single("file"), async (req, res) => {
    try {
      const { parentId } = req.body || {};
      const file = req.file;
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
      const targetParentId = (typeof parentId === "string" && parentId.trim()) ? parentId.trim() : rootFolderId;

      if (!file) {
        return res.status(400).json({ error: "Archivo faltante." });
      }
      if (!rootFolderId || !DRIVE_ID_REGEX.test(targetParentId)) {
        return res.status(400).json({ error: "Carpeta destino inválida." });
      }

      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);

      const insideRoot = await isDriveItemWithinRoot(drive, targetParentId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Destino fuera de la Biblioteca del Seminario." });
      }

      const safeFileName = path.basename(file.originalname || "documento").slice(0, 180);

      const response = await drive.files.create({
        requestBody: {
          name: safeFileName,
          parents: [targetParentId],
        },
        media: {
          mimeType: file.mimetype,
          body: Readable.from(file.buffer),
        },
        fields: "id, name, webViewLink",
        supportsAllDrives: true,
      });

      try {
        await drive.permissions.create({
          fileId: response.data.id!,
          requestBody: {
            role: "reader",
            type: "anyone",
          },
          supportsAllDrives: true,
        });
      } catch (permError) {
        console.warn("No se pudo hacer el archivo público:", permError);
      }

      res.json(response.data);
    } catch (error: any) {
      console.error("Error subiendo archivo:", error);
      res.status(500).json({ error: "Error al subir archivo." });
    }
  });

  // --- ELIMINAR ARCHIVO O CARPETA ---
  app.delete("/api/library/file/:fileId", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const fileId = String(Array.isArray(req.params.fileId) ? req.params.fileId[0] : req.params.fileId || "");
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";

      if (!DRIVE_ID_REGEX.test(fileId)) {
        return res.status(400).json({ error: "Identificador de archivo inválido." });
      }
      if (fileId === rootFolderId) {
        return res.status(403).json({ error: "No se puede eliminar la carpeta raíz de la Biblioteca." });
      }

      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);

      const insideRoot = await isDriveItemWithinRoot(drive, fileId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "El recurso no pertenece a la Biblioteca autorizada." });
      }

      await drive.files.delete({ 
        fileId,
        supportsAllDrives: true 
      });

      res.json({ success: true });
    } catch (error: any) {
      console.error("Error eliminando archivo:", error);
      res.status(500).json({ error: "Error al eliminar archivo." });
    }
  });

  app.get("/api/library/download/:fileId", requireAuth, async (req, res) => {
    const fileId = String(Array.isArray(req.params.fileId) ? req.params.fileId[0] : req.params.fileId || "");

    try {
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
      if (!DRIVE_ID_REGEX.test(fileId)) {
        return res.status(400).json({ error: "Identificador de archivo inválido." });
      }

      const drive = getDriveClient(["https://www.googleapis.com/auth/drive.readonly"]);

      const insideRoot = await isDriveItemWithinRoot(drive, fileId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Archivo fuera de la Biblioteca autorizada." });
      }

      const fileMetadata = await drive.files.get({
        fileId,
        fields: "id, name, mimeType, size",
        supportsAllDrives: true,
      });

      const { name, mimeType, size } = fileMetadata.data;
      const isGoogleType = mimeType?.startsWith("application/vnd.google-apps.");
      let finalMimeType = mimeType || "application/octet-stream";
      let finalFileName = path.basename(name || "archivo");

      if (isGoogleType) {
        let exportMimeType = "application/pdf";
        let extension = ".pdf";

        if (mimeType === "application/vnd.google-apps.spreadsheet") {
          exportMimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
          extension = ".xlsx";
        } else if (mimeType === "application/vnd.google-apps.presentation") {
          exportMimeType = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
          extension = ".pptx";
        }

        const exportResponse = await drive.files.export(
          { fileId, mimeType: exportMimeType },
          { responseType: "stream" }
        );
        
        finalMimeType = exportMimeType;
        if (!finalFileName.toLowerCase().endsWith(extension)) {
          finalFileName += extension;
        }

        const encodedFileName = encodeURIComponent(finalFileName);
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedFileName}`);
        res.setHeader("Content-Type", finalMimeType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        (exportResponse.data as unknown as NodeJS.ReadableStream).pipe(res);
      } else {
        const response = await drive.files.get(
          { fileId, alt: "media", acknowledgeAbuse: true },
          { responseType: "stream" }
        );

        const encodedFileName = encodeURIComponent(finalFileName);
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedFileName}`);
        res.setHeader("Content-Type", finalMimeType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (size) {
          res.setHeader("Content-Length", size);
        }
        (response.data as unknown as NodeJS.ReadableStream).pipe(res);
      }

    } catch (error: any) {
      console.error("[Download] Error:", error.message);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error al procesar la descarga." });
      }
    }
  });

  // --- ENDPOINTS DE TAREAS ELIMINADOS ---
  // Los alumnos enviarán sus tareas por correo o WhatsApp.

  // ==========================================
  // --- SERVICIO DE YOUTUBE (Caché en memoria del servidor) ---
  // ==========================================

  interface YouTubeVideoItem {
    id: string;
    module_id: string;
    module_title: string;
    year_level: number;
    academic_year: number;
    playlist_id: string | null;
    youtube_video_id: string;
    title: string;
    description_excerpt: string | null;
    thumbnail_url: string | null;
    published_at: string;
    synced_at: string;
    visible: boolean;
  }

  interface YouTubeServerCacheEntry<T> {
    data: T;
    expiresAt: number;
  }

  const youtubeServerCache = new Map<string, YouTubeServerCacheEntry<any>>();
  const inflightYoutubeRequests = new Map<string, Promise<any>>();
  const YOUTUBE_TTL_MS = 10 * 60 * 1000; // 10 minutos de caché en memoria

  function getYouTubeApiKey(): string {
    return (process.env.YOUTUBE_API_KEY || '').trim();
  }

  function extractPlaylistIdServer(url: string | undefined): string | null {
    if (!url) return null;
    const match = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
    return match ? match[1] : null;
  }

  function extractDirectVideoIdServer(url: string | undefined): string | null {
    if (!url) return null;
    if (url.includes('list=')) return null;
    const match = url.match(/(?:youtu\.be\/|v\/|watch\?v=|\/live\/|\/shorts\/)([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  }

  const YOUTUBE_ALLOWED_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtu.be'
  ]);

  function validateYoutubePlaylistUrl(rawUrl: unknown): { valid: boolean; normalized: string; error?: string } {
    if (rawUrl === null || rawUrl === undefined) {
      return { valid: true, normalized: '' };
    }
    if (typeof rawUrl !== 'string') {
      return { valid: false, normalized: '', error: 'El enlace debe ser texto válido.' };
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { valid: true, normalized: '' };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        return { valid: false, normalized: '', error: 'Solo se permiten enlaces seguros (https://).' };
      }
      if (!YOUTUBE_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
        return { valid: false, normalized: '', error: 'El enlace debe pertenecer a YouTube (youtube.com o youtu.be).' };
      }
      const hasPlaylist = Boolean(extractPlaylistIdServer(trimmed));
      const hasVideo = Boolean(extractDirectVideoIdServer(trimmed));
      if (!hasPlaylist && !hasVideo) {
        return { valid: false, normalized: '', error: 'El enlace debe incluir una lista (?list=...) o un video válido de YouTube.' };
      }
      return { valid: true, normalized: trimmed };
    } catch {
      return { valid: false, normalized: '', error: 'Formato de enlace URL inválido.' };
    }
  }

  const SAFE_ICON_REGEX = /^fa-[a-z0-9-]+$/i;

  function normalizeModuleIcon(raw: unknown, fallback = 'fa-play-circle'): string {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (SAFE_ICON_REGEX.test(trimmed)) return trimmed;
    }
    return fallback;
  }

  function slugifyModulePart(text: string): string {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'clase';
  }

  const SERVER_CLASSES_BY_YEAR: Record<number, Array<{ id: string; title: string; description: string; icon: string; playlistUrl: string }>> = {
    1: [
      { id: 'y1-m1', title: 'Teología Sistemática', description: 'Estudio ordenado de las doctrinas bíblicas.', icon: 'fa-layer-group', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqhowjB6GStsshBwhq_r9mO' },
      { id: 'y1-m2', title: 'Hermenéutica', description: 'Principios básicos de interpretación bíblica.', icon: 'fa-search', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoMAYaokRqhfOoQ2Uu350n4' },
      { id: 'y1-m3', title: 'Pentateuco', description: 'Estudio de los primeros cinco libros de la Biblia.', icon: 'fa-scroll', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZr3j2su5jYUgx-D0amHyvMw' },
      { id: 'y1-m4', title: 'Homilética', description: 'Preparación y entrega de mensajes bíblicos.', icon: 'fa-microphone', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZpRAzduXRMiLVq2sncg1Ouk' }
    ],
    2: [
      { id: 'y2-m1', title: 'Liderazgo Espiritual', description: 'Principios bíblicos para el liderazgo cristiano.', icon: 'fa-users', playlistUrl: '' },
      { id: 'y2-m2', title: 'Libros Históricos', description: 'Historia de Israel y contexto bíblico.', icon: 'fa-landmark', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZpKYVc6QXTSJyH_Wy72Z6hk' },
      { id: 'y2-m3', title: 'Evangelios Sinópticos', description: 'Vida y obra de Jesucristo según Mateo, Marcos y Lucas.', icon: 'fa-cross', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoKFHjf_HD0V_NxqS51-vgW' },
      { id: 'y2-m4', title: 'Ética Cristiana', description: 'La conducta cristiana a la luz de las Escrituras.', icon: 'fa-balance-scale-left', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqbPrxaTwWUv9PlvzxC_g6w' }
    ],
    3: [
      { id: 'y3-m1', title: 'Teología Juanina', description: 'Estudio profundo de los escritos del apóstol Juan.', icon: 'fa-book-bible', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZruyjDUVjsjodoP562s4IWP' },
      { id: 'y3-m2', title: 'Hechos', description: 'Historia de la iglesia primitiva, los viajes misioneros y la expansión del evangelio.', icon: 'fa-earth-americas', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZojs9wxnDLaNqXjwLjsCCzx' },
      { id: 'y3-m3', title: 'Libros Poéticos', description: 'Análisis literario y espiritual de Salmos, Proverbios, Job, Eclesiastés y Cantares.', icon: 'fa-feather-pointed', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqcFShdUPDp3BImSGxqKwD5' },
      { id: 'y3-m4', title: 'Romanos y Gálatas', description: 'Exposición doctrinal fundamental sobre la justificación, la fe y la vida cristiana.', icon: 'fa-scroll', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZodLZEnIy0zGZvna1RhHjvZ' }
    ],
    4: [
      { id: 'y4-m1', title: '1° y 2° Corintios', description: 'Estudio exegético de las cartas de Pablo a la iglesia en Corinto.', icon: 'fa-envelope-open-text', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZrNec9-o32NA_NTCj2Gw63T' },
      { id: 'y4-m2', title: 'Libros Proféticos', description: 'Análisis de los profetas mayores y menores, su contexto histórico y mensaje mesiánico.', icon: 'fa-fire-alt', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZq5ynNVsXtiFIEEu-AjqjqC' },
      { id: 'y4-m3', title: 'Epístolas Paulinas I', description: 'Primer grupo de cartas del apóstol Pablo, analizando su estructura y propósito teológico.', icon: 'fa-pen-nib', playlistUrl: 'https://www.youtube.com/playlist?list=PLOK3nRoFcMe8' },
      { id: 'y4-m4', title: 'Religiones Comparadas', description: 'Estudio de las principales religiones del mundo y sectas desde una perspectiva bíblica.', icon: 'fa-balance-scale', playlistUrl: '' }
    ],
    5: [
      { id: 'y5-m1', title: 'Epístolas Paulinas II', description: 'Estudio continuado de las epístolas del apóstol Pablo y su aplicación eclesial.', icon: 'fa-envelope-open-text', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoykWRcE4cp0IWqpzGSXkPP' },
      { id: 'y5-m2', title: 'Dinámicas de Grupos Pequeños', description: 'Herramientas prácticas para la formación de creyentes y liderazgo efectivo.', icon: 'fa-people-arrows', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoWJDwZDjrFQkXo2o9CrCxl' },
      { id: 'y5-m3', title: 'Apocalipsis y Daniel', description: 'Doctrina de las últimas cosas, profecía bíblica y el plan final de Dios.', icon: 'fa-hourglass-half', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZrNZV1m5ga66lO8gjC5jgx7' },
      { id: 'y5-m4', title: 'Epístolas Universales', description: 'Santiago, Pedro, Juan y Judas: Exhortaciones a la iglesia general.', icon: 'fa-globe', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZpg_W3L6NG-6NYehfSd76Zf' }
    ],
    6: [
      { id: 'y6-m1', title: 'Homilética II', description: 'Perfeccionamiento en la preparación y entrega de sermones.', icon: 'fa-microphone-alt', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqZ_vJnHZpOhWG1Pe8n6LpC' },
      { id: 'y6-m2', title: 'Historia de la Iglesia', description: 'Estudio del desarrollo de la iglesia cristiana desde los apóstoles hasta la actualidad.', icon: 'fa-monument', playlistUrl: 'https://www.youtube.com/playlist?list=PLWDUq3zNJXFg' },
      { id: 'y6-m3', title: 'Hermenéutica II', description: 'Reglas y métodos avanzados de interpretación bíblica.', icon: 'fa-search', playlistUrl: 'https://www.youtube.com/playlist?list=PLWg_ID6b5ShA' },
      { id: 'y6-m4', title: 'Apologética', description: 'Defensa racional y bíblica de la fe cristiana ante los desafíos contemporáneos.', icon: 'fa-shield-alt', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqA_qBxVJ7XeHqtw9pD9ZZE' }
    ]
  };

  interface PlaylistCycleRow {
    year: number;
    label: string;
    is_visible: boolean;
    sort_order: number;
    updated_at: string | null;
  }

  let playlistCyclesCache: {
    rows: PlaylistCycleRow[];
    migrationPending: boolean;
    expiresAt: number;
  } | null = null;
  const runtimeCycleOverrides = new Map<number, PlaylistCycleRow>();
  const runtimeDeletedCycles = new Set<number>();

  async function loadPlaylistCycles(): Promise<{
    rows: PlaylistCycleRow[];
    migrationPending: boolean;
  }> {
    if (playlistCyclesCache && Date.now() < playlistCyclesCache.expiresAt) {
      return {
        rows: playlistCyclesCache.rows,
        migrationPending: playlistCyclesCache.migrationPending,
      };
    }

    const cycleMap = new Map<number, PlaylistCycleRow>([
      [2025, { year: 2025, label: 'Ciclo 2025', is_visible: true, sort_order: 2025, updated_at: null }],
      [2026, { year: 2026, label: 'Ciclo 2026', is_visible: true, sort_order: 2026, updated_at: null }],
    ]);

    try {
      const { settings } = await loadInstitutionalSettingsFromDb();
      if (settings?.academic_year && !cycleMap.has(settings.academic_year)) {
        cycleMap.set(settings.academic_year, {
          year: settings.academic_year,
          label: `Ciclo ${settings.academic_year}`,
          is_visible: true,
          sort_order: settings.academic_year,
          updated_at: null,
        });
      }
    } catch {
      // Ignorar si settings aún no responde
    }

    let migrationPending = false;
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { data, error } = await supabaseAdmin
        .from('playlist_cycles')
        .select('year, label, is_visible, sort_order, updated_at')
        .order('year', { ascending: true });

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (error.code === '42P01' || error.code === 'PGRST205' || msg.includes('playlist_cycles') || msg.includes('does not exist')) {
          migrationPending = true;
        }
      } else if (Array.isArray(data)) {
        for (const row of data) {
          const y = Number(row?.year);
          if (Number.isInteger(y) && y >= 2020 && y <= 2100) {
            cycleMap.set(y, {
              year: y,
              label: typeof row.label === 'string' && row.label.trim() ? row.label.trim() : `Ciclo ${y}`,
              is_visible: row.is_visible !== false,
              sort_order: typeof row.sort_order === 'number' ? row.sort_order : y,
              updated_at: row.updated_at || null,
            });
          }
        }
      }
    } catch {
      migrationPending = true;
    }

    for (const delYear of runtimeDeletedCycles) {
      cycleMap.delete(delYear);
    }
    for (const [yr, row] of runtimeCycleOverrides.entries()) {
      if (!runtimeDeletedCycles.has(yr)) {
        cycleMap.set(yr, row);
      }
    }

    const rows = Array.from(cycleMap.values()).sort((a, b) => a.year - b.year);
    playlistCyclesCache = {
      rows,
      migrationPending,
      expiresAt: Date.now() + 60 * 1000,
    };
    return { rows, migrationPending };
  }

  interface PlaylistOverrideRow {
    module_id: string;
    year_level: number;
    academic_year: number | null;
    title: string;
    description: string;
    icon: string;
    playlist_url: string;
    is_released: boolean;
    is_custom: boolean;
    is_deleted: boolean;
    sort_order: number;
    updated_at: string | null;
  }

  let playlistOverridesCache: {
    rows: Map<string, PlaylistOverrideRow>;
    migrationPending: boolean;
    expiresAt: number;
  } | null = null;
  const runtimePlaylistOverrides = new Map<string, PlaylistOverrideRow>();

  async function loadPlaylistOverrides(): Promise<{
    rows: Map<string, PlaylistOverrideRow>;
    migrationPending: boolean;
  }> {
    if (playlistOverridesCache && Date.now() < playlistOverridesCache.expiresAt) {
      return {
        rows: playlistOverridesCache.rows,
        migrationPending: playlistOverridesCache.migrationPending,
      };
    }

    const merged = new Map<string, PlaylistOverrideRow>();
    let migrationPending = false;

    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { data, error } = await supabaseAdmin
        .from('module_playlists')
        .select('module_id, year_level, academic_year, title, description, icon, playlist_url, is_released, is_custom, is_deleted, sort_order, updated_at');

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (error.code === '42703' || msg.includes('academic_year') || msg.includes('is_released') || msg.includes('is_custom') || msg.includes('description')) {
          migrationPending = true;
          const fallback = await supabaseAdmin
            .from('module_playlists')
            .select('module_id, year_level, title, playlist_url, is_released, updated_at');
          if (fallback.error) {
            const legacyFallback = await supabaseAdmin
              .from('module_playlists')
              .select('module_id, year_level, title, playlist_url, updated_at');
            if (!legacyFallback.error && Array.isArray(legacyFallback.data)) {
              for (const row of legacyFallback.data) {
                if (row?.module_id) {
                  merged.set(row.module_id, {
                    module_id: row.module_id,
                    year_level: Number(row.year_level) || 1,
                    academic_year: null,
                    title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : row.module_id,
                    description: '',
                    icon: 'fa-play-circle',
                    playlist_url: typeof row.playlist_url === 'string' ? row.playlist_url : '',
                    is_released: true,
                    is_custom: false,
                    is_deleted: false,
                    sort_order: 0,
                    updated_at: row.updated_at || null,
                  });
                }
              }
            }
          } else if (Array.isArray(fallback.data)) {
            for (const row of fallback.data) {
              if (row?.module_id) {
                merged.set(row.module_id, {
                  module_id: row.module_id,
                  year_level: Number(row.year_level) || 1,
                  academic_year: null,
                  title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : row.module_id,
                  description: '',
                  icon: 'fa-play-circle',
                  playlist_url: typeof row.playlist_url === 'string' ? row.playlist_url : '',
                  is_released: row.is_released !== false,
                  is_custom: false,
                  is_deleted: false,
                  sort_order: 0,
                  updated_at: row.updated_at || null,
                });
              }
            }
          }
        } else if (error.code === '42P01' || msg.includes('does not exist') || msg.includes('module_playlists')) {
          migrationPending = true;
        }
      } else if (Array.isArray(data)) {
        for (const row of data) {
          if (row?.module_id) {
            const ay = row.academic_year === null || row.academic_year === undefined ? null : Number(row.academic_year);
            merged.set(row.module_id, {
              module_id: row.module_id,
              year_level: Number(row.year_level) || 1,
              academic_year: ay && Number.isInteger(ay) ? ay : null,
              title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : row.module_id,
              description: typeof row.description === 'string' ? row.description : '',
              icon: normalizeModuleIcon(row.icon),
              playlist_url: typeof row.playlist_url === 'string' ? row.playlist_url : '',
              is_released: row.is_released !== false,
              is_custom: Boolean(row.is_custom),
              is_deleted: Boolean(row.is_deleted),
              sort_order: typeof row.sort_order === 'number' ? row.sort_order : 0,
              updated_at: row.updated_at || null,
            });
          }
        }
      }
    } catch {
      migrationPending = true;
    }

    for (const [k, v] of runtimePlaylistOverrides.entries()) {
      merged.set(k, v);
    }

    playlistOverridesCache = {
      rows: merged,
      migrationPending,
      expiresAt: Date.now() + 60 * 1000,
    };

    return { rows: merged, migrationPending };
  }

  interface EffectiveClassModule {
    id: string;
    year_level: number;
    academic_year: number | null;
    title: string;
    description: string;
    icon: string;
    playlistUrl: string;
    defaultPlaylistUrl: string;
    isCustom: boolean;
    isCustomOverride: boolean;
    isReleased: boolean;
    sortOrder: number;
    updated_at: string | null;
  }

  async function getEffectiveClassesByYear(): Promise<{
    byYear: Record<number, EffectiveClassModule[]>;
    cycles: PlaylistCycleRow[];
    migrationPending: boolean;
  }> {
    const [{ rows, migrationPending: modMigPending }, { rows: cycles, migrationPending: cycMigPending }] =
      await Promise.all([loadPlaylistOverrides(), loadPlaylistCycles()]);

    const byYear: Record<number, EffectiveClassModule[]> = {
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: [],
    };
    const seenIds = new Set<string>();

    for (const [yearKey, mods] of Object.entries(SERVER_CLASSES_BY_YEAR)) {
      const defaultYearNum = Number(yearKey);
      mods.forEach((m, idx) => {
        seenIds.add(m.id);
        const override = rows.get(m.id);
        if (override?.is_deleted) return;
        const targetYearLevel =
          override && Number.isInteger(override.year_level) && override.year_level >= 1 && override.year_level <= 6
            ? override.year_level
            : defaultYearNum;
        if (!byYear[targetYearLevel]) byYear[targetYearLevel] = [];
        byYear[targetYearLevel].push({
          id: m.id,
          year_level: targetYearLevel,
          academic_year: override ? override.academic_year : null,
          title: override && override.title ? override.title : m.title,
          description: override && override.description ? override.description : m.description,
          icon: override && override.icon ? normalizeModuleIcon(override.icon, m.icon) : m.icon,
          playlistUrl: override ? override.playlist_url : m.playlistUrl,
          defaultPlaylistUrl: m.playlistUrl,
          isCustom: false,
          isCustomOverride: Boolean(override),
          isReleased: override ? override.is_released !== false : true,
          sortOrder: override?.sort_order ?? idx + 1,
          updated_at: override?.updated_at || null,
        });
      });
    }

    for (const [modId, row] of rows.entries()) {
      if (seenIds.has(modId) || row.is_deleted) continue;
      const yl = Number.isInteger(row.year_level) && row.year_level >= 1 && row.year_level <= 6 ? row.year_level : 1;
      if (!byYear[yl]) byYear[yl] = [];
      byYear[yl].push({
        id: row.module_id,
        year_level: yl,
        academic_year: row.academic_year,
        title: row.title || row.module_id,
        description: row.description || 'Módulo personalizado del seminario.',
        icon: normalizeModuleIcon(row.icon),
        playlistUrl: row.playlist_url || '',
        defaultPlaylistUrl: '',
        isCustom: true,
        isCustomOverride: true,
        isReleased: row.is_released !== false,
        sortOrder: row.sort_order || 50,
        updated_at: row.updated_at || null,
      });
    }

    for (const yl of Object.keys(byYear)) {
      byYear[Number(yl)].sort((a, b) => {
        const ayA = a.academic_year ?? 0;
        const ayB = b.academic_year ?? 0;
        if (ayA !== ayB) return ayA - ayB;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.title.localeCompare(b.title, 'es');
      });
    }

    return {
      byYear,
      cycles,
      migrationPending: modMigPending || cycMigPending,
    };
  }

  interface UserClassAccessProfile {
    isStaff: boolean;
    studentYear: number;
    unlockedYears: number[];
    unlockedModules: string[];
  }

  async function getUserClassAccessProfile(authUser: AuthenticatedRequest["authUser"]): Promise<UserClassAccessProfile> {
    const role = String(authUser?.role || "student").toLowerCase();
    const isStaff = role === "teacher" || role === "admin";
    if (isStaff || !authUser?.id) {
      return { isStaff, studentYear: 1, unlockedYears: [], unlockedModules: [] };
    }

    const supabaseAdmin = getSupabaseAdmin();
    try {
      const { data, error } = await supabaseAdmin
        .from("profiles")
        .select("year_level, current_group_level, unlocked_years, unlocked_modules")
        .eq("id", authUser.id)
        .maybeSingle();

      if (error) {
        const fallback = await supabaseAdmin
          .from("profiles")
          .select("year_level, current_group_level")
          .eq("id", authUser.id)
          .maybeSingle();
        const yr = Number(fallback.data?.current_group_level || fallback.data?.year_level) || 1;
        return { isStaff: false, studentYear: yr, unlockedYears: [], unlockedModules: [] };
      }

      const yr = Number(data?.current_group_level || data?.year_level) || 1;
      return {
        isStaff: false,
        studentYear: yr,
        unlockedYears: sanitizeUnlockedYears(data?.unlocked_years),
        unlockedModules: sanitizeUnlockedModules(data?.unlocked_modules),
      };
    } catch {
      return { isStaff: false, studentYear: 1, unlockedYears: [], unlockedModules: [] };
    }
  }

  function isModuleCycleVisible(
    academicYear: number | null | undefined,
    cycles: PlaylistCycleRow[]
  ): boolean {
    if (cycles.length === 0) return true;
    if (academicYear !== null && academicYear !== undefined) {
      const match = cycles.find((c) => c.year === academicYear);
      return match ? match.is_visible : true;
    }
    const legacyCycles = cycles.filter((c) => c.year <= 2026);
    if (legacyCycles.length === 0) return false;
    return legacyCycles.some((c) => c.is_visible);
  }

  function evaluateModuleAccess(
    mod: { id: string; year_level: number; academic_year?: number | null; isReleased: boolean },
    access: UserClassAccessProfile,
    cycles: PlaylistCycleRow[] = []
  ): {
    accessible: boolean;
    reason: 'own_year' | 'unlocked_year' | 'explicit_module' | 'not_released' | 'other_year' | 'cycle_hidden' | 'staff';
  } {
    if (access.isStaff) {
      return { accessible: true, reason: 'staff' };
    }
    if (!isModuleCycleVisible(mod.academic_year, cycles)) {
      return { accessible: false, reason: 'cycle_hidden' };
    }
    if (access.unlockedModules.includes(mod.id)) {
      return { accessible: true, reason: 'explicit_module' };
    }
    const isOwnYear = mod.year_level === access.studentYear;
    const isUnlockedYear = access.unlockedYears.includes(mod.year_level);
    if (isOwnYear || isUnlockedYear) {
      if (mod.isReleased) {
        return { accessible: true, reason: isOwnYear ? 'own_year' : 'unlocked_year' };
      }
      return { accessible: false, reason: 'not_released' };
    }
    return { accessible: false, reason: 'other_year' };
  }

  async function fetchYoutubeVideosForModuleServer(mod: { id: string; title: string; year_level: number; playlistUrl?: string }): Promise<YouTubeVideoItem[]> {
    const apiKey = getYouTubeApiKey();
    if (!apiKey) {
      const err: any = new Error("Configuración de YouTube no disponible.");
      err.code = "KEY_MISSING";
      err.status = 503;
      throw err;
    }

    const playlistId = extractPlaylistIdServer(mod.playlistUrl);
    const directVideoId = extractDirectVideoIdServer(mod.playlistUrl);

    if (!playlistId && !directVideoId) {
      return [];
    }

    let apiUrl = '';
    if (playlistId) {
      apiUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails,status&maxResults=50&playlistId=${playlistId}&key=${apiKey}`;
    } else {
      apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${directVideoId}&key=${apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch(apiUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) {
        if (res.status === 403 || res.status === 429) {
          const err: any = new Error("Cuota de consultas de YouTube excedida o sin autorización.");
          err.code = "QUOTA_EXCEEDED";
          err.status = 429;
          throw err;
        }
        const err: any = new Error(`Error en el servicio de YouTube (${res.status}).`);
        err.code = "API_ERROR";
        err.status = res.status;
        throw err;
      }

      const data = await res.json();
      const items = data.items || [];

      const validVideos = items.filter((item: any) =>
        item.status?.privacyStatus !== 'private' &&
        item.status?.privacyStatus !== 'privacyStatusUnspecified' &&
        item.snippet?.title !== 'Private video' &&
        item.snippet?.title !== 'Deleted video'
      );

      const now = new Date().toISOString();
      const parsed: YouTubeVideoItem[] = validVideos.map((item: any) => {
        const videoId = playlistId ? item.snippet?.resourceId?.videoId : item.id;
        const pubDateStr = item.contentDetails?.videoPublishedAt || item.snippet?.videoPublishedAt || item.snippet?.publishedAt;
        if (!videoId || !pubDateStr) return null;

        const publishedAt = new Date(pubDateStr);
        const videoAcademicYear = publishedAt.getFullYear();

        return {
          id: `${mod.id}-${videoId}`,
          module_id: mod.id,
          module_title: mod.title,
          year_level: mod.year_level,
          academic_year: videoAcademicYear,
          playlist_id: playlistId || null,
          youtube_video_id: videoId,
          title: item.snippet?.title || 'Clase de YouTube',
          description_excerpt: item.snippet?.description ? item.snippet.description.substring(0, 240) : null,
          thumbnail_url: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || null,
          published_at: publishedAt.toISOString(),
          synced_at: now,
          visible: true
        };
      }).filter(Boolean);

      parsed.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());
      return parsed;
    } catch (err: any) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        const timeoutErr: any = new Error("Tiempo de espera agotado al conectar con YouTube.");
        timeoutErr.code = "UNAVAILABLE";
        timeoutErr.status = 504;
        throw timeoutErr;
      }
      throw err;
    }
  }

  function fetchYoutubeCached<T>(cacheKey: string, fetcher: () => Promise<T>): Promise<T> {
    const cached = youtubeServerCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return Promise.resolve(cached.data);
    }

    const inflight = inflightYoutubeRequests.get(cacheKey);
    if (inflight) {
      return inflight;
    }

    const promise = fetcher()
      .then((data) => {
        youtubeServerCache.set(cacheKey, { data, expiresAt: Date.now() + YOUTUBE_TTL_MS });
        return data;
      })
      .finally(() => {
        inflightYoutubeRequests.delete(cacheKey);
      });

    inflightYoutubeRequests.set(cacheKey, promise);
    return promise;
  }

  async function persistPlaylistUpsertRows(
    upsertRows: Array<{
      module_id: string;
      year_level: number;
      academic_year: number | null;
      title: string;
      description: string;
      icon: string;
      playlist_url: string;
      is_released: boolean;
      is_custom: boolean;
      is_deleted: boolean;
      sort_order: number;
      updated_by: string | null;
      updated_at: string;
    }>
  ): Promise<{ ok: boolean; migrationPending: boolean; error?: string }> {
    for (const row of upsertRows) {
      runtimePlaylistOverrides.set(row.module_id, {
        module_id: row.module_id,
        year_level: row.year_level,
        academic_year: row.academic_year,
        title: row.title,
        description: row.description,
        icon: row.icon,
        playlist_url: row.playlist_url,
        is_released: row.is_released,
        is_custom: row.is_custom,
        is_deleted: row.is_deleted,
        sort_order: row.sort_order,
        updated_at: row.updated_at,
      });
    }

    let migrationPending = false;
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { error } = await supabaseAdmin
        .from('module_playlists')
        .upsert(upsertRows, { onConflict: 'module_id' });

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (error.code === '42703' || msg.includes('academic_year') || msg.includes('is_custom') || msg.includes('description') || msg.includes('is_released')) {
          migrationPending = true;
          const legacyRows = upsertRows.map((r) => ({
            module_id: r.module_id,
            year_level: r.year_level,
            title: r.title,
            playlist_url: r.playlist_url,
            is_released: r.is_released,
            updated_by: r.updated_by,
            updated_at: r.updated_at,
          }));
          const fallback = await supabaseAdmin
            .from('module_playlists')
            .upsert(legacyRows, { onConflict: 'module_id' });
          if (fallback.error) {
            const fMsg = String(fallback.error.message || '').toLowerCase();
            if (fallback.error.code === '42703' || fMsg.includes('is_released')) {
              const bareRows = legacyRows.map(({ is_released: _drop, ...rest }) => rest);
              await supabaseAdmin.from('module_playlists').upsert(bareRows, { onConflict: 'module_id' });
            } else if (!(fallback.error.code === '42P01' || fMsg.includes('does not exist'))) {
              return { ok: false, migrationPending, error: `No se pudo guardar en Supabase: ${fallback.error.message}` };
            }
          }
        } else if (error.code === '42P01' || msg.includes('does not exist') || msg.includes('module_playlists')) {
          migrationPending = true;
        } else {
          return { ok: false, migrationPending, error: `No se pudo guardar en Supabase: ${error.message}` };
        }
      }
    } catch (dbErr: any) {
      migrationPending = true;
      console.warn("[Server YouTube] Migración de playlists pendiente:", dbErr?.message);
    }

    playlistOverridesCache = null;
    youtubeServerCache.clear();
    inflightYoutubeRequests.clear();
    return { ok: true, migrationPending };
  }

  async function persistCycleUpsertRows(
    cycleRows: Array<{
      year: number;
      label: string;
      is_visible: boolean;
      sort_order: number;
      updated_by: string | null;
      updated_at: string;
    }>
  ): Promise<{ ok: boolean; migrationPending: boolean; error?: string }> {
    for (const r of cycleRows) {
      runtimeDeletedCycles.delete(r.year);
      runtimeCycleOverrides.set(r.year, {
        year: r.year,
        label: r.label,
        is_visible: r.is_visible,
        sort_order: r.sort_order,
        updated_at: r.updated_at,
      });
    }

    let migrationPending = false;
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { error } = await supabaseAdmin
        .from('playlist_cycles')
        .upsert(cycleRows, { onConflict: 'year' });

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (error.code === '42P01' || error.code === 'PGRST205' || msg.includes('playlist_cycles') || msg.includes('does not exist')) {
          migrationPending = true;
        } else {
          return { ok: false, migrationPending, error: `No se pudo guardar el ciclo en Supabase: ${error.message}` };
        }
      }
    } catch {
      migrationPending = true;
    }

    playlistCyclesCache = null;
    youtubeServerCache.clear();
    return { ok: true, migrationPending };
  }

  app.get("/api/youtube/playlists", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rawPreviewYear = Number(req.query.previewStudentYear);
      const isAdminStudentPreview =
        String(req.authUser?.role || "").toLowerCase() === "admin" &&
        Number.isInteger(rawPreviewYear) &&
        rawPreviewYear >= 1 &&
        rawPreviewYear <= 6;

      const [{ byYear, cycles, migrationPending }, baseViewerAccess] = await Promise.all([
        getEffectiveClassesByYear(),
        getUserClassAccessProfile(req.authUser),
      ]);

      const viewerAccess = isAdminStudentPreview
        ? {
            isStaff: false,
            studentYear: rawPreviewYear,
            unlockedYears: [] as number[],
            unlockedModules: [] as string[],
          }
        : baseViewerAccess;

      const visibleCycles = viewerAccess.isStaff
        ? cycles
        : cycles.filter((c) => c.is_visible);

      const modules = Object.entries(byYear)
        .sort(([a], [b]) => Number(a) - Number(b))
        .flatMap(([yearStr, list]) =>
          list.map((m) => {
            const evalRes = evaluateModuleAccess(m, viewerAccess, cycles);
            return {
              id: m.id,
              year_level: Number(yearStr),
              academic_year: m.academic_year,
              title: m.title,
              description: m.description,
              icon: m.icon,
              playlistUrl: evalRes.accessible ? m.playlistUrl : "",
              defaultPlaylistUrl: viewerAccess.isStaff ? m.defaultPlaylistUrl : "",
              isCustom: m.isCustom,
              isCustomOverride: m.isCustomOverride,
              isReleased: m.isReleased,
              accessible: evalRes.accessible,
              lockReason: evalRes.reason,
              sortOrder: m.sortOrder,
              updated_at: m.updated_at,
            };
          })
        );
      return res.json({ modules, cycles: visibleCycles, migrationPending, viewerAccess });
    } catch (error: any) {
      console.error("[Server YouTube] Error en /api/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "SERVER_ERROR", message: "No se pudieron cargar las listas de reproducción." });
    }
  });

  app.post("/api/admin/youtube/playlists", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      if (!rawTitle || rawTitle.length > 140) {
        return res.status(400).json({ error: "El nombre de la clase o módulo es obligatorio (máximo 140 caracteres)." });
      }

      const yearLevel = Number(req.body?.year_level);
      if (!Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 6) {
        return res.status(400).json({ error: "Debes elegir un nivel curricular entre 1° y 6° Año." });
      }

      let academicYear: number | null = null;
      if (req.body?.academic_year !== null && req.body?.academic_year !== undefined && req.body?.academic_year !== '') {
        const parsedAy = Number(req.body.academic_year);
        if (!Number.isInteger(parsedAy) || parsedAy < 2020 || parsedAy > 2100) {
          return res.status(400).json({ error: "El año lectivo debe estar entre 2020 y 2100." });
        }
        academicYear = parsedAy;
      }

      const urlCheck = validateYoutubePlaylistUrl(req.body?.playlist_url ?? '');
      if (!urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.error || "URL de YouTube inválida." });
      }

      const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 300) : '';
      const icon = normalizeModuleIcon(req.body?.icon, 'fa-play-circle');
      const isReleased = typeof req.body?.is_released === 'boolean' ? req.body.is_released : true;

      const { rows: currentCycles } = await loadPlaylistCycles();
      const nowIso = new Date().toISOString();
      let cycleMigrationPending = false;
      if (academicYear !== null && !currentCycles.some((c) => c.year === academicYear)) {
        const cycSave = await persistCycleUpsertRows([
          {
            year: academicYear,
            label: `Ciclo ${academicYear}`,
            is_visible: true,
            sort_order: academicYear,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso,
          },
        ]);
        cycleMigrationPending = cycSave.migrationPending;
      }

      const suffix = crypto.randomBytes(2).toString("hex");
      const moduleId = `c${academicYear || 'base'}-y${yearLevel}-${slugifyModulePart(rawTitle)}-${suffix}`.slice(0, 72);

      const persistRes = await persistPlaylistUpsertRows([
        {
          module_id: moduleId,
          year_level: yearLevel,
          academic_year: academicYear,
          title: rawTitle,
          description: description || `Clase oficial de ${yearLevel}° Año.`,
          icon,
          playlist_url: urlCheck.normalized,
          is_released: isReleased,
          is_custom: true,
          is_deleted: false,
          sort_order: 50,
          updated_by: req.authUser?.id || null,
          updated_at: nowIso,
        },
      ]);

      if (!persistRes.ok) {
        return res.status(500).json({ error: persistRes.error || "No se pudo crear la playlist." });
      }

      const pending = persistRes.migrationPending || cycleMigrationPending;
      return res.status(201).json({
        success: true,
        module_id: moduleId,
        migrationPending: pending,
        message: pending
          ? `Clase "${rawTitle}" creada en vivo. Ejecuta el script SQL de Playlists y Ciclos en Supabase para conservarla tras reiniciar.`
          : `Clase "${rawTitle}" creada correctamente.`,
      });
    } catch (error: any) {
      console.error("[Server YouTube] Error en POST /api/admin/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "Error inesperado al crear la lista de reproducción." });
    }
  });

  app.put("/api/admin/youtube/playlists", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items)
        ? req.body.items
        : req.body?.module_id
          ? [req.body]
          : null;

      if (!rawItems || rawItems.length === 0) {
        return res.status(400).json({ error: "Debes enviar al menos un módulo para actualizar." });
      }

      const { byYear, cycles } = await getEffectiveClassesByYear();
      const catalogMap = new Map<string, EffectiveClassModule>();
      for (const mods of Object.values(byYear)) {
        for (const mod of mods) {
          catalogMap.set(mod.id, mod);
        }
      }

      const nowIso = new Date().toISOString();
      const upsertRows: Array<{
        module_id: string;
        year_level: number;
        academic_year: number | null;
        title: string;
        description: string;
        icon: string;
        playlist_url: string;
        is_released: boolean;
        is_custom: boolean;
        is_deleted: boolean;
        sort_order: number;
        updated_by: string | null;
        updated_at: string;
      }> = [];
      const cyclesToEnsure = new Set<number>();

      for (const item of rawItems) {
        const modId = typeof item?.module_id === 'string' ? item.module_id.trim() : '';
        const meta = catalogMap.get(modId);
        if (!meta) {
          return res.status(400).json({ error: `Módulo no reconocido: ${modId || '(vacío)'}` });
        }

        let nextTitle = meta.title;
        if (item?.title !== undefined) {
          const t = typeof item.title === 'string' ? item.title.trim() : '';
          if (!t || t.length > 140) {
            return res.status(400).json({ error: "El nombre del módulo no puede estar vacío (máx. 140 caracteres)." });
          }
          nextTitle = t;
        }

        let nextDescription = meta.description;
        if (item?.description !== undefined) {
          nextDescription = typeof item.description === 'string' ? item.description.trim().slice(0, 300) : '';
        }

        let nextYearLevel = meta.year_level;
        if (item?.year_level !== undefined) {
          const yl = Number(item.year_level);
          if (!Number.isInteger(yl) || yl < 1 || yl > 6) {
            return res.status(400).json({ error: `${nextTitle}: Nivel curricular inválido (debe ser 1 a 6).` });
          }
          nextYearLevel = yl;
        }

        let nextAcademicYear = meta.academic_year;
        if (item?.academic_year !== undefined) {
          if (item.academic_year === null || item.academic_year === '') {
            nextAcademicYear = null;
          } else {
            const ay = Number(item.academic_year);
            if (!Number.isInteger(ay) || ay < 2020 || ay > 2100) {
              return res.status(400).json({ error: `${nextTitle}: Año lectivo inválido.` });
            }
            nextAcademicYear = ay;
            if (!cycles.some((c) => c.year === ay)) {
              cyclesToEnsure.add(ay);
            }
          }
        }

        let nextIcon = meta.icon;
        if (item?.icon !== undefined) {
          nextIcon = normalizeModuleIcon(item.icon, meta.icon);
        }

        let nextUrl = meta.playlistUrl;
        if (item?.playlist_url !== undefined) {
          const check = validateYoutubePlaylistUrl(item.playlist_url);
          if (!check.valid) {
            return res.status(400).json({ error: `${nextTitle}: ${check.error}` });
          }
          nextUrl = check.normalized;
        }

        const nextReleased =
          typeof item?.is_released === 'boolean' ? item.is_released : meta.isReleased;
        const nextSortOrder =
          typeof item?.sort_order === 'number' && Number.isFinite(item.sort_order)
            ? Math.round(item.sort_order)
            : meta.sortOrder;

        upsertRows.push({
          module_id: meta.id,
          year_level: nextYearLevel,
          academic_year: nextAcademicYear,
          title: nextTitle,
          description: nextDescription,
          icon: nextIcon,
          playlist_url: nextUrl,
          is_released: nextReleased,
          is_custom: meta.isCustom,
          is_deleted: false,
          sort_order: nextSortOrder,
          updated_by: req.authUser?.id || null,
          updated_at: nowIso,
        });
      }

      let cycleMigPending = false;
      if (cyclesToEnsure.size > 0) {
        const cycRes = await persistCycleUpsertRows(
          Array.from(cyclesToEnsure).map((yr) => ({
            year: yr,
            label: `Ciclo ${yr}`,
            is_visible: true,
            sort_order: yr,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso,
          }))
        );
        cycleMigPending = cycRes.migrationPending;
      }

      const persistRes = await persistPlaylistUpsertRows(upsertRows);
      if (!persistRes.ok) {
        return res.status(500).json({ error: persistRes.error });
      }

      const pending = persistRes.migrationPending || cycleMigPending;
      return res.json({
        success: true,
        updated: upsertRows.length,
        migrationPending: pending,
        message: pending
          ? "Cambios aplicados en vivo. Ejecuta el script SQL de Playlists y Ciclos en Supabase para hacerlos permanentes."
          : `Se actualizaron ${upsertRows.length} módulo(s) correctamente.`,
      });
    } catch (error: any) {
      console.error("[Server YouTube] Error en PUT /api/admin/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "Error inesperado al guardar las listas de reproducción." });
    }
  });

  app.delete("/api/admin/youtube/playlists/:moduleId", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const moduleId = String(Array.isArray(req.params.moduleId) ? req.params.moduleId[0] : req.params.moduleId || "").trim();
      if (!MODULE_ID_SAFE_REGEX.test(moduleId)) {
        return res.status(400).json({ error: "Identificador de módulo inválido." });
      }

      const { byYear } = await getEffectiveClassesByYear();
      let found: EffectiveClassModule | null = null;
      for (const mods of Object.values(byYear)) {
        const hit = mods.find((m) => m.id === moduleId);
        if (hit) {
          found = hit;
          break;
        }
      }
      if (!found) {
        return res.status(404).json({ error: "Módulo o clase no encontrado." });
      }

      const nowIso = new Date().toISOString();
      let migrationPending = false;

      if (found.isCustom) {
        runtimePlaylistOverrides.delete(moduleId);
        try {
          const supabaseAdmin = getSupabaseAdmin();
          const { error } = await supabaseAdmin.from('module_playlists').delete().eq('module_id', moduleId);
          if (error) {
            const msg = String(error.message || '').toLowerCase();
            if (error.code === '42P01' || msg.includes('does not exist')) migrationPending = true;
          }
        } catch {
          migrationPending = true;
        }
        playlistOverridesCache = null;
        youtubeServerCache.clear();
        inflightYoutubeRequests.clear();
      } else {
        const softRes = await persistPlaylistUpsertRows([
          {
            module_id: found.id,
            year_level: found.year_level,
            academic_year: found.academic_year,
            title: found.title,
            description: found.description,
            icon: found.icon,
            playlist_url: found.playlistUrl,
            is_released: false,
            is_custom: false,
            is_deleted: true,
            sort_order: found.sortOrder,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso,
          },
        ]);
        migrationPending = softRes.migrationPending;
      }

      return res.json({
        success: true,
        migrationPending,
        message: `Se eliminó "${found.title}" del catálogo de clases.`,
      });
    } catch (error: any) {
      console.error("[Server YouTube] Error en DELETE /api/admin/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "No se pudo eliminar el módulo." });
    }
  });

  app.post("/api/admin/youtube/cycles", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const year = Number(req.body?.year);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        return res.status(400).json({ error: "El año del ciclo debe ser un número entre 2020 y 2100." });
      }

      const rawLabel = typeof req.body?.label === 'string' && req.body.label.trim()
        ? req.body.label.trim().slice(0, 60)
        : `Ciclo ${year}`;
      const isVisible = typeof req.body?.is_visible === 'boolean' ? req.body.is_visible : true;
      const hideOtherCycles = Boolean(req.body?.hide_other_cycles);
      const copyMode = req.body?.copy_mode === 'structure_only' || req.body?.copy_mode === 'with_urls'
        ? req.body.copy_mode
        : 'empty';
      const copyFromYearRaw = req.body?.copy_from_year;
      const copyFromYear =
        copyFromYearRaw === null || copyFromYearRaw === undefined || copyFromYearRaw === ''
          ? null
          : Number(copyFromYearRaw);

      const { byYear, cycles: existingCycles } = await getEffectiveClassesByYear();
      const nowIso = new Date().toISOString();

      const cycleUpserts: Array<{
        year: number;
        label: string;
        is_visible: boolean;
        sort_order: number;
        updated_by: string | null;
        updated_at: string;
      }> = [];

      if (hideOtherCycles) {
        for (const c of existingCycles) {
          if (c.year !== year) {
            cycleUpserts.push({
              year: c.year,
              label: c.label,
              is_visible: false,
              sort_order: c.sort_order,
              updated_by: req.authUser?.id || null,
              updated_at: nowIso,
            });
          }
        }
      }

      cycleUpserts.push({
        year,
        label: rawLabel,
        is_visible: isVisible,
        sort_order: year,
        updated_by: req.authUser?.id || null,
        updated_at: nowIso,
      });

      const cycSave = await persistCycleUpsertRows(cycleUpserts);
      if (!cycSave.ok) {
        return res.status(500).json({ error: cycSave.error });
      }

      let clonedCount = 0;
      let modMigPending = false;
      if (copyMode !== 'empty') {
        const allFlat = Object.values(byYear).flat();
        const sourceMods = allFlat.filter((m) => {
          if (copyFromYear === null) return m.academic_year === null;
          return m.academic_year === copyFromYear || (m.academic_year === null && copyFromYear <= 2026);
        });

        const cloneRows = sourceMods.map((m, idx) => {
          const rand = crypto.randomBytes(2).toString("hex");
          const clonedId = `c${year}-y${m.year_level}-${slugifyModulePart(m.title)}-${rand}`.slice(0, 72);
          return {
            module_id: clonedId,
            year_level: m.year_level,
            academic_year: year,
            title: m.title,
            description: m.description,
            icon: m.icon,
            playlist_url: copyMode === 'with_urls' ? m.playlistUrl : '',
            is_released: true,
            is_custom: true,
            is_deleted: false,
            sort_order: idx + 1,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso,
          };
        });

        if (cloneRows.length > 0) {
          const cloneSave = await persistPlaylistUpsertRows(cloneRows);
          clonedCount = cloneRows.length;
          modMigPending = cloneSave.migrationPending;
        }
      }

      const pending = cycSave.migrationPending || modMigPending;
      return res.status(201).json({
        success: true,
        year,
        clonedCount,
        migrationPending: pending,
        message: clonedCount > 0
          ? `${rawLabel} creado con ${clonedCount} módulos copiados.${hideOtherCycles ? ' Los demás años quedaron ocultos.' : ''}`
          : `${rawLabel} creado correctamente. Ya puedes agregar sus clases.${hideOtherCycles ? ' Los demás años quedaron ocultos.' : ''}`,
      });
    } catch (error: any) {
      console.error("[Server YouTube] Error en POST /api/admin/youtube/cycles:", error?.message || error);
      return res.status(500).json({ error: "No se pudo crear el ciclo académico." });
    }
  });

  app.put("/api/admin/youtube/cycles/:year", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const year = Number(Array.isArray(req.params.year) ? req.params.year[0] : req.params.year);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        return res.status(400).json({ error: "Año inválido." });
      }

      const { rows: existingCycles } = await loadPlaylistCycles();
      const target = existingCycles.find((c) => c.year === year) || {
        year,
        label: `Ciclo ${year}`,
        is_visible: true,
        sort_order: year,
        updated_at: null,
      };

      const hideOtherCycles = Boolean(req.body?.hide_other_cycles);
      const nextVisible = hideOtherCycles
        ? true
        : typeof req.body?.is_visible === 'boolean'
          ? req.body.is_visible
          : target.is_visible;
      const nextLabel =
        typeof req.body?.label === 'string' && req.body.label.trim()
          ? req.body.label.trim().slice(0, 60)
          : target.label;

      const nowIso = new Date().toISOString();
      const upserts: Array<{
        year: number;
        label: string;
        is_visible: boolean;
        sort_order: number;
        updated_by: string | null;
        updated_at: string;
      }> = [];

      if (hideOtherCycles) {
        for (const c of existingCycles) {
          if (c.year !== year) {
            upserts.push({
              year: c.year,
              label: c.label,
              is_visible: false,
              sort_order: c.sort_order,
              updated_by: req.authUser?.id || null,
              updated_at: nowIso,
            });
          }
        }
      }

      upserts.push({
        year,
        label: nextLabel,
        is_visible: nextVisible,
        sort_order: target.sort_order,
        updated_by: req.authUser?.id || null,
        updated_at: nowIso,
      });

      const cycSave = await persistCycleUpsertRows(upserts);
      if (!cycSave.ok) {
        return res.status(500).json({ error: cycSave.error });
      }

      return res.json({
        success: true,
        migrationPending: cycSave.migrationPending,
        message: hideOtherCycles
          ? `Solo ${nextLabel} quedó visible para los alumnos (se ocultaron los demás años).`
          : `${nextLabel}: ${nextVisible ? 'Visible para alumnos' : 'Oculto a alumnos'}.`,
      });
    } catch (error: any) {
      console.error("[Server YouTube] Error en PUT /api/admin/youtube/cycles/:year:", error?.message || error);
      return res.status(500).json({ error: "No se pudo actualizar el ciclo." });
    }
  });

  app.post("/api/admin/youtube/cycles/visibility-bulk", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const { rows: existingCycles } = await loadPlaylistCycles();
      const nowIso = new Date().toISOString();
      const showAll = Boolean(req.body?.show_all);
      const onlyYear = req.body?.only_year !== undefined ? Number(req.body.only_year) : null;

      const upserts = existingCycles.map((c) => ({
        year: c.year,
        label: c.label,
        is_visible: showAll ? true : onlyYear !== null ? c.year === onlyYear : c.is_visible,
        sort_order: c.sort_order,
        updated_by: req.authUser?.id || null,
        updated_at: nowIso,
      }));

      const cycSave = await persistCycleUpsertRows(upserts);
      if (!cycSave.ok) {
        return res.status(500).json({ error: cycSave.error });
      }

      return res.json({
        success: true,
        migrationPending: cycSave.migrationPending,
        message: showAll
          ? "Todos los ciclos quedaron visibles."
          : onlyYear !== null
            ? `Solo el Ciclo ${onlyYear} quedó visible para los alumnos.`
            : "Visibilidad de ciclos actualizada.",
      });
    } catch (error: any) {
      console.error("[Server YouTube] Error en POST /api/admin/youtube/cycles/visibility-bulk:", error?.message || error);
      return res.status(500).json({ error: "No se pudo actualizar la visibilidad de los ciclos." });
    }
  });

  app.delete("/api/admin/youtube/cycles/:year", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const year = Number(Array.isArray(req.params.year) ? req.params.year[0] : req.params.year);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        return res.status(400).json({ error: "Año inválido." });
      }

      const { rows: existingCycles } = await loadPlaylistCycles();
      if (existingCycles.length <= 1) {
        return res.status(400).json({ error: "Debe quedar al menos un ciclo registrado en el portal." });
      }

      runtimeDeletedCycles.add(year);
      runtimeCycleOverrides.delete(year);
      playlistCyclesCache = null;

      let migrationPending = false;
      try {
        const supabaseAdmin = getSupabaseAdmin();
        const { error } = await supabaseAdmin.from('playlist_cycles').delete().eq('year', year);
        if (error) {
          const msg = String(error.message || '').toLowerCase();
          if (error.code === '42P01' || error.code === 'PGRST205' || msg.includes('does not exist')) {
            migrationPending = true;
          }
        }
      } catch {
        migrationPending = true;
      }

      return res.json({
        success: true,
        migrationPending,
        message: `Ciclo ${year} eliminado de la lista.`,
      });
    } catch (error: any) {
      console.error("[Server YouTube] Error en DELETE /api/admin/youtube/cycles/:year:", error?.message || error);
      return res.status(500).json({ error: "No se pudo eliminar el ciclo." });
    }
  });

  app.get("/api/youtube/latest", requireAuth, async (req: AuthenticatedRequest, res) => {
    const requestedYear = parseInt(req.query.yearLevel as string) || 4;
    const academicYear = parseInt(req.query.academicYear as string) || 2026;

    try {
      const [{ byYear, cycles }, viewerAccess] = await Promise.all([
        getEffectiveClassesByYear(),
        getUserClassAccessProfile(req.authUser),
      ]);

      const effectiveYear = viewerAccess.isStaff ? requestedYear : viewerAccess.studentYear;
      const candidateModules = (byYear[effectiveYear] || []).filter((m) => {
        const matchesCycle = m.academic_year === academicYear || (m.academic_year === null && academicYear <= 2026);
        return matchesCycle && evaluateModuleAccess(m, viewerAccess, cycles).accessible && Boolean(m.playlistUrl);
      });

      if (candidateModules.length === 0) {
        return res.json({ video: null, message: "Aún no hay clases liberadas para tu nivel." });
      }

      const allVideos: YouTubeVideoItem[] = [];
      for (const mod of candidateModules) {
        try {
          const videos = await fetchYoutubeCached(`module_${mod.id}`, () =>
            fetchYoutubeVideosForModuleServer({
              id: mod.id,
              title: mod.title,
              year_level: mod.year_level,
              playlistUrl: mod.playlistUrl
            })
          );
          allVideos.push(...videos);
        } catch (modErr: any) {
          if (modErr.code === 'QUOTA_EXCEEDED' || modErr.code === 'KEY_MISSING') {
            throw modErr;
          }
        }
      }

      if (allVideos.length === 0) {
        return res.json({ video: null, message: "Aún no hay clases sincronizadas para el ciclo vigente." });
      }

      allVideos.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());
      const matchAcademicYear = allVideos.find(v => v.academic_year === academicYear);
      const selectedVideo = matchAcademicYear || allVideos[0];

      return res.json({
        video: selectedVideo,
        message: null
      });
    } catch (error: any) {
      console.error(`[Server YouTube] Error en /api/youtube/latest:`, error.message);
      const status = error.status || 500;
      return res.status(status).json({
        video: null,
        error: error.code || "SERVER_ERROR",
        message: error.message || "No fue posible cargar la última clase desde YouTube."
      });
    }
  });

  app.get("/api/youtube/module-videos", requireAuth, async (req: AuthenticatedRequest, res) => {
    const moduleId = req.query.moduleId as string;
    if (!moduleId) {
      return res.status(400).json({ error: "INVALID_PARAM", message: "El parámetro moduleId es requerido." });
    }

    const cacheKey = `module_${moduleId}`;

    try {
      const [{ byYear, cycles }, viewerAccess] = await Promise.all([
        getEffectiveClassesByYear(),
        getUserClassAccessProfile(req.authUser),
      ]);

      let targetMod: { id: string; title: string; year_level: number; academic_year: number | null; playlistUrl: string; isReleased: boolean } | null = null;
      for (const [lvl, mods] of Object.entries(byYear)) {
        const found = mods.find(m => m.id === moduleId);
        if (found) {
          targetMod = { ...found, year_level: parseInt(lvl) };
          break;
        }
      }

      if (!targetMod) {
        return res.status(404).json({ videos: [], error: "NOT_FOUND", message: "Módulo no encontrado." });
      }

      const accessCheck = evaluateModuleAccess(targetMod, viewerAccess, cycles);
      if (!accessCheck.accessible) {
        return res.status(403).json({
          videos: [],
          error: "FORBIDDEN",
          message: accessCheck.reason === 'cycle_hidden'
            ? "Este ciclo académico se encuentra oculto temporalmente por administración."
            : accessCheck.reason === 'not_released'
              ? "Este módulo aún no ha sido liberado por administración."
              : "Este módulo pertenece a otro año académico no habilitado en tu perfil."
        });
      }

      if (!targetMod.playlistUrl) {
        return res.json({ videos: [] });
      }

      const videos = await fetchYoutubeCached(cacheKey, () => fetchYoutubeVideosForModuleServer(targetMod!));
      return res.json({ videos });
    } catch (error: any) {
      console.error(`[Server YouTube] Error en /api/youtube/module-videos (${moduleId}):`, error.message);
      const status = error.status || 500;
      return res.status(status).json({
        videos: [],
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener los videos del módulo."
      });
    }
  });

  app.post("/api/youtube/refresh", youtubeRefreshLimiter, requireAuth, requireStaff, (_req, res) => {
    playlistOverridesCache = null;
    playlistCyclesCache = null;
    youtubeServerCache.clear();
    inflightYoutubeRequests.clear();
    res.json({
      success: true,
      updated: 1,
      errors: 0,
      skipped: 0,
      synced_at: new Date().toISOString(),
      message: "Caché en memoria del servidor limpiada exitosamente."
    });
  });

  // ==========================================
  // --- PARÁMETROS INSTITUCIONALES EDITABLES ---
  // ==========================================
  app.get("/api/institutional-settings", async (_req, res) => {
    try {
      const result = await loadInstitutionalSettingsFromDb();
      res.json(result);
    } catch (error: any) {
      console.error("Error leyendo parámetros institucionales:", error);
      res.json({ settings: DEFAULT_INSTITUTIONAL_SETTINGS, migrationPending: true });
    }
  });

  app.put("/api/admin/institutional-settings", strictAdminLimiter, requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const cleanStr = (val: unknown, fallback: string, maxLen: number) => {
        if (typeof val !== "string") return fallback;
        const trimmed = val.trim().slice(0, maxLen);
        return trimmed.length > 0 ? trimmed : fallback;
      };

      const academicYearRaw = Number(body.academic_year);
      const academicYear =
        Number.isInteger(academicYearRaw) && academicYearRaw >= 2000 && academicYearRaw <= 2100
          ? academicYearRaw
          : DEFAULT_INSTITUTIONAL_SETTINGS.academic_year;

      const moduleHoursRaw = Number(body.module_hours_default);
      const moduleHoursDefault =
        Number.isInteger(moduleHoursRaw) && moduleHoursRaw >= 1 && moduleHoursRaw <= 200
          ? moduleHoursRaw
          : DEFAULT_INSTITUTIONAL_SETTINGS.module_hours_default;

      const enrollmentFeeRaw = Number(body.enrollment_fee_clp);
      const enrollmentFeeClp =
        Number.isFinite(enrollmentFeeRaw) && enrollmentFeeRaw >= 0 && enrollmentFeeRaw <= 2000000
          ? Math.round(enrollmentFeeRaw)
          : DEFAULT_INSTITUTIONAL_SETTINGS.enrollment_fee_clp;

      const monthlyFeeRaw = Number(body.monthly_fee_clp);
      const monthlyFeeClp =
        Number.isFinite(monthlyFeeRaw) && monthlyFeeRaw >= 0 && monthlyFeeRaw <= 2000000
          ? Math.round(monthlyFeeRaw)
          : DEFAULT_INSTITUTIONAL_SETTINGS.monthly_fee_clp;

      const treasuryEmail = cleanStr(body.treasury_email, DEFAULT_INSTITUTIONAL_SETTINGS.treasury_email, 140);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(treasuryEmail)) {
        return res.status(400).json({ error: "El correo de tesorería no tiene un formato válido." });
      }

      const currentLoaded = await loadInstitutionalSettingsFromDb();
      if (body.billing_end_month !== undefined) {
        const parsedEndMonth = Number(body.billing_end_month);
        if (!Number.isInteger(parsedEndMonth) || parsedEndMonth < 3 || parsedEndMonth > 12) {
          return res.status(400).json({ error: "El mes de cierre de cobros debe estar entre Marzo (3) y Diciembre (12)." });
        }
      }
      const billingEndMonth = sanitizeBillingEndMonth(
        body.billing_end_month,
        currentLoaded.settings.billing_end_month ?? (academicYear === 2026 ? 11 : 12)
      );
      const billingEndMonthByYear = sanitizeBillingEndMonthByYear(
        body.billing_end_month_by_year ?? currentLoaded.settings.billing_end_month_by_year,
        academicYear,
        billingEndMonth
      );
      const defaultLabelForEndMonth = formatBillingMonthsLabelServer(billingEndMonth);

      const nextRow: InstitutionalSettingsServer = {
        id: "default",
        academic_year: academicYear,
        module_hours_default: moduleHoursDefault,
        enrollment_fee_clp: enrollmentFeeClp,
        monthly_fee_clp: monthlyFeeClp,
        billing_months_label: cleanStr(body.billing_months_label, defaultLabelForEndMonth, 80),
        billing_end_month: billingEndMonth,
        billing_end_month_by_year: billingEndMonthByYear,
        bank_name: cleanStr(body.bank_name, DEFAULT_INSTITUTIONAL_SETTINGS.bank_name, 80),
        account_type: cleanStr(body.account_type, DEFAULT_INSTITUTIONAL_SETTINGS.account_type, 80),
        account_holder: cleanStr(body.account_holder, DEFAULT_INSTITUTIONAL_SETTINGS.account_holder, 140),
        account_rut: cleanStr(body.account_rut, DEFAULT_INSTITUTIONAL_SETTINGS.account_rut, 30),
        account_number: cleanStr(body.account_number, DEFAULT_INSTITUTIONAL_SETTINGS.account_number, 60),
        treasury_email: treasuryEmail,
        treasury_whatsapp: cleanStr(body.treasury_whatsapp, DEFAULT_INSTITUTIONAL_SETTINGS.treasury_whatsapp, 40),
        maintenance_mode: Boolean(currentLoaded.settings.maintenance_mode),
        maintenance_message: currentLoaded.settings.maintenance_message || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_message,
        maintenance_verse: currentLoaded.settings.maintenance_verse || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_verse,
        annual_rotation_schedule: currentLoaded.settings.annual_rotation_schedule ?? null,
        site_cms_config: currentLoaded.settings.site_cms_config ?? null,
        updated_at: new Date().toISOString(),
      };

      serverBillingEndMonthOverride = {
        billing_end_month: billingEndMonth,
        billing_end_month_by_year: billingEndMonthByYear,
        billing_months_label: nextRow.billing_months_label,
      };

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const upsertPayload: Record<string, any> = {
        id: nextRow.id,
        academic_year: nextRow.academic_year,
        module_hours_default: nextRow.module_hours_default,
        enrollment_fee_clp: nextRow.enrollment_fee_clp,
        monthly_fee_clp: nextRow.monthly_fee_clp,
        billing_months_label: nextRow.billing_months_label,
        billing_end_month: nextRow.billing_end_month,
        billing_end_month_by_year: nextRow.billing_end_month_by_year,
        bank_name: nextRow.bank_name,
        account_type: nextRow.account_type,
        account_holder: nextRow.account_holder,
        account_rut: nextRow.account_rut,
        account_number: nextRow.account_number,
        treasury_email: nextRow.treasury_email,
        treasury_whatsapp: nextRow.treasury_whatsapp,
        updated_at: nextRow.updated_at,
        updated_by: req.authUser?.id || null,
      };

      let workingPayload: Record<string, any> = { ...upsertPayload };
      let data: any = null;
      let error: any = null;

      for (let attempt = 0; attempt < 4; attempt++) {
        const resUpsert = await dbClient
          .from("institutional_settings")
          .upsert(workingPayload, { onConflict: "id" })
          .select()
          .single();
        data = resUpsert.data;
        error = resUpsert.error;
        if (!error) break;

        const missingCol = extractMissingColumnName(error);
        if (missingCol && Object.prototype.hasOwnProperty.call(workingPayload, missingCol)) {
          delete workingPayload[missingCol];
          continue;
        }
        break;
      }

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any).code || "");
        if (code === "42P01" || code === "PGRST205" || msg.includes("institutional_settings") || msg.includes("does not exist")) {
          return res.status(409).json({
            error: "Falta ejecutar la migración SQL de Parámetros Institucionales en Supabase.",
            migrationPending: true,
          });
        }
        throw error;
      }

      const saved = {
        ...nextRow,
        ...(data || {}),
        billing_end_month: sanitizeBillingEndMonth(data?.billing_end_month, nextRow.billing_end_month),
        billing_end_month_by_year: sanitizeBillingEndMonthByYear(
          data?.billing_end_month_by_year ?? nextRow.billing_end_month_by_year,
          academicYear,
          sanitizeBillingEndMonth(data?.billing_end_month, nextRow.billing_end_month)
        ),
        maintenance_mode:
          typeof data?.maintenance_mode === "boolean"
            ? data.maintenance_mode
            : nextRow.maintenance_mode,
        maintenance_message:
          typeof data?.maintenance_message === "string" && data.maintenance_message.trim()
            ? data.maintenance_message
            : nextRow.maintenance_message,
        maintenance_verse:
          typeof data?.maintenance_verse === "string" && data.maintenance_verse.trim()
            ? data.maintenance_verse
            : nextRow.maintenance_verse,
        site_cms_config:
          data && Object.prototype.hasOwnProperty.call(data, "site_cms_config")
            ? data.site_cms_config ?? null
            : nextRow.site_cms_config ?? null,
      } as InstitutionalSettingsServer;

      institutionalSettingsCache = {
        settings: saved,
        migrationPending: false,
        expiresAt: Date.now() + 60 * 1000,
      };

      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "settings",
        action: "institutional_settings_updated",
        entity_type: "institutional_settings",
        entity_id: "default",
        target_label: `Ciclo ${saved.academic_year}`,
        summary: `Parámetros institucionales actualizados (Ciclo ${saved.academic_year}, Matrícula $${saved.enrollment_fee_clp.toLocaleString("es-CL")}, Mensualidad $${saved.monthly_fee_clp.toLocaleString("es-CL")}, Cierre mes ${saved.billing_end_month}).`,
        details: {
          academic_year: saved.academic_year,
          module_hours_default: saved.module_hours_default,
          enrollment_fee_clp: saved.enrollment_fee_clp,
          monthly_fee_clp: saved.monthly_fee_clp,
          billing_end_month: saved.billing_end_month,
          bank_name: saved.bank_name,
        },
      });

      return res.json({
        success: true,
        settings: saved,
        migrationPending: false,
      });
    } catch (error: any) {
      console.error("Error guardando parámetros institucionales:", error);
      return res.status(500).json({ error: error?.message || "No se pudieron guardar los parámetros." });
    }
  });

  // --- ADMINISTRADOR GENERAL, SALUD SQL Y RESPALDO: registrado en server/routes/generalAdminRoutes.ts ---

  // ==========================================
  // --- COMUNIDAD EN TIEMPO REAL (CHAT GRUPAL + WEBSOCKET) ---
  // ==========================================
  const VALID_CHAT_CHANNELS = new Set([
    "general",
    "prayer",
    "year_1",
    "year_2",
    "year_3",
    "year_4",
    "year_5",
    "year_6",
  ]);
  const CHAT_CHANNEL_LABELS: Record<string, string> = {
    general: "Muro General",
    prayer: "Oración y Comunión",
    year_1: "1° Año",
    year_2: "2° Año",
    year_3: "3° Año",
    year_4: "4° Año",
    year_5: "5° Año",
    year_6: "6° Año",
  };
  const VALID_CHAT_CATEGORIES = new Set(["question", "reflection", "prayer", "resource"]);

  // Anti-spam de correos: cooldown en memoria de 30s por (emisor, receptor, tipo). Cero cron jobs o timers.
  const emailDispatchCooldowns = new Map<string, number>();

  async function sendServerEmailJS(params: {
    senderId: string;
    recipientEmail: string;
    recipientName: string;
    eventType: string;
    subject: string;
    message: string;
  }): Promise<{ sent: boolean; reason?: string }> {
    const cleanEmail = (params.recipientEmail || "").trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { sent: false, reason: "INVALID_RECIPIENT_EMAIL" };
    }

    const serviceId = (process.env.EMAILJS_SERVICE_ID || process.env.VITE_EMAILJS_SERVICE_ID || "").trim();
    const templateId = (process.env.EMAILJS_TEMPLATE_ID || process.env.VITE_EMAILJS_TEMPLATE_ID || "").trim();
    const publicKey = (process.env.EMAILJS_PUBLIC_KEY || process.env.VITE_EMAILJS_PUBLIC_KEY || "").trim();
    const privateKey = (process.env.EMAILJS_PRIVATE_KEY || "").trim();

    if (!serviceId || !templateId || !publicKey) {
      return { sent: false, reason: "EMAILJS_NOT_CONFIGURED" };
    }

    const now = Date.now();
    if (emailDispatchCooldowns.size > 500) {
      for (const [k, exp] of emailDispatchCooldowns.entries()) {
        if (exp <= now) emailDispatchCooldowns.delete(k);
      }
    }

    const dedupeKey = `${params.senderId}:${cleanEmail}:${params.eventType}`;
    const blockedUntil = emailDispatchCooldowns.get(dedupeKey) || 0;
    if (now < blockedUntil) {
      return { sent: false, reason: "COOLDOWN_ACTIVE" };
    }
    emailDispatchCooldowns.set(dedupeKey, now + 30_000);

    try {
      const payload: Record<string, any> = {
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        template_params: {
          to_name: params.recipientName || "Estudiante",
          to_email: cleanEmail,
          from_name: "Seminario Bíblico Logos",
          subject: params.subject,
          message: params.message,
        },
      };
      if (privateKey) {
        payload.accessToken = privateKey;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const emailRes = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }).finally(() => clearTimeout(timeoutId));

      if (!emailRes.ok) {
        const errText = await emailRes.text().catch(() => "");
        console.warn("[EmailJS Server] Rechazado:", emailRes.status, errText.slice(0, 140));
        return { sent: false, reason: `HTTP_${emailRes.status}` };
      }

      return { sent: true };
    } catch (err: any) {
      console.warn("[EmailJS Server] Error de red:", err?.message || err);
      return { sent: false, reason: "NETWORK_ERROR" };
    }
  }

  interface ChatClientSession {
    ws: WebSocket;
    user: AuthUser;
    channelKey: string;
  }

  const chatClients = new Set<ChatClientSession>();

  const GLOBAL_BADGE_CHANNEL = "__global_badge__";
  const CHAT_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
  const COMMUNITY_STORAGE_BUCKETS = new Set(["community-attachments", "student-attachments"]);

  function sanitizeSafeWebUrl(raw: unknown): string | null {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 1000) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }

  function parseCommunityStorageRef(
    raw: unknown,
    expectedChannelKey: string
  ): { bucket: string; storagePath: string } | null {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith("community-storage://")) return null;
    const rest = trimmed.slice("community-storage://".length);
    const slashIdx = rest.indexOf("/");
    if (slashIdx <= 0) return null;
    const bucket = rest.slice(0, slashIdx);
    const rawPath = rest.slice(slashIdx + 1);
    if (!COMMUNITY_STORAGE_BUCKETS.has(bucket)) return null;
    if (!rawPath || rawPath.includes("..") || rawPath.includes("\\")) return null;
    const normalized = path.posix.normalize(rawPath).replace(/^\/+/, "");
    const serverPrefix = `community/${expectedChannelKey}/`;
    const userScopedPattern = new RegExp(`^[0-9a-f-]{36}/community/${expectedChannelKey.replace(/[^a-z0-9_]/gi, "")}/`, "i");
    if (!normalized.startsWith(serverPrefix) && !userScopedPattern.test(normalized)) return null;
    return { bucket, storagePath: normalized };
  }

  function getChannelPresence(channelKey: string) {
    if (channelKey === GLOBAL_BADGE_CHANNEL) return [];
    const seen = new Map<string, { userId: string; fullName: string; role: AuthUser["role"] }>();
    for (const c of chatClients) {
      if (c.channelKey === channelKey && c.ws.readyState === WebSocket.OPEN) {
        seen.set(c.user.id, {
          userId: c.user.id,
          fullName: c.user.full_name || "Miembro",
          role: c.user.role,
        });
      }
    }
    return Array.from(seen.values());
  }

  function broadcastToChatChannel(channelKey: string, payload: Record<string, any>, excludeWs?: WebSocket) {
    if (channelKey === GLOBAL_BADGE_CHANNEL) return;
    const encoded = JSON.stringify(payload);
    for (const c of chatClients) {
      if (c.channelKey === channelKey && c.ws.readyState === WebSocket.OPEN && c.ws !== excludeWs) {
        try {
          c.ws.send(encoded);
        } catch {
          // Ignorar socket cerrado
        }
      }
    }
  }

  function broadcastPresence(channelKey: string) {
    if (channelKey === GLOBAL_BADGE_CHANNEL) return;
    broadcastToChatChannel(channelKey, {
      type: "presence:update",
      channelKey,
      onlineUsers: getChannelPresence(channelKey),
    });
  }

  function isUserAllowedInChatChannel(authUser: AuthUser, channelKey: string): boolean {
    if (!VALID_CHAT_CHANNELS.has(channelKey)) return false;
    if (authUser.role === "teacher" || authUser.role === "admin") return true;
    if (channelKey === "general" || channelKey === "prayer") return true;
    if (channelKey.startsWith("year_")) {
      const targetYear = Number(channelKey.replace("year_", ""));
      return Number.isFinite(targetYear) && targetYear === authUser.student_year;
    }
    return false;
  }

  function notifyGlobalUnreadBadges(
    channelKey: string,
    payload: { messageId: string; authorId: string; created_at: string }
  ) {
    const encoded = JSON.stringify({
      type: "chat:unread:new",
      channelKey,
      messageId: payload.messageId,
      authorId: payload.authorId,
      created_at: payload.created_at,
    });
    for (const c of chatClients) {
      if (
        c.channelKey === GLOBAL_BADGE_CHANNEL &&
        c.ws.readyState === WebSocket.OPEN &&
        c.user.id !== payload.authorId &&
        isUserAllowedInChatChannel(c.user, channelKey)
      ) {
        try {
          c.ws.send(encoded);
        } catch {
          // Ignorar socket cerrado
        }
      }
    }
  }

  function notifyUserSessionsWs(targetUserId: string, payload: Record<string, any>) {
    const encoded = JSON.stringify(payload);
    for (const c of chatClients) {
      if (c.user.id === targetUserId && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(encoded);
        } catch {
          // Ignorar socket cerrado
        }
      }
    }
  }

  // Nómina segura de participantes para @menciones en el canal (nunca expone emails ni teléfonos)
  app.get("/api/community/roster", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const channelKey = typeof req.query.channel_key === "string" ? req.query.channel_key.trim() : "general";
      if (!VALID_CHAT_CHANNELS.has(channelKey)) {
        return res.status(400).json({ error: "Canal inválido." });
      }
      if (!isUserAllowedInChatChannel(req.authUser!, channelKey)) {
        return res.status(403).json({
          error: "Solo puedes consultar participantes de tus salas permitidas."
        });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      let profileRes = await dbClient
        .from("profiles")
        .select("id, full_name, role, year_level, current_group_level")
        .order("full_name", { ascending: true });

      if (profileRes.error && extractMissingColumnName(profileRes.error)) {
        profileRes = await dbClient
          .from("profiles")
          .select("id, full_name, role, year_level")
          .order("full_name", { ascending: true }) as any;
      }

      if (profileRes.error) throw profileRes.error;

      const targetYear = channelKey.startsWith("year_") ? Number(channelKey.replace("year_", "")) : null;
      const members = (profileRes.data || [])
        .filter((p: any) => p?.id && p?.full_name)
        .filter((p: any) => {
          if (!targetYear) return true;
          const r = String(p.role || "").toLowerCase();
          if (r === "admin" || r === "teacher") return true;
          const lvl = Number(p.current_group_level || p.year_level || 1);
          return lvl === targetYear;
        })
        .map((p: any) => ({
          id: String(p.id),
          full_name: String(p.full_name),
          role: String(p.role || "student") as "student" | "teacher" | "admin",
          year_level: Number(p.current_group_level || p.year_level || 1),
        }));

      return res.json({ members });
    } catch (error: any) {
      console.error("Error cargando nómina de chat:", error);
      return res.status(500).json({ error: "No se pudo cargar la lista de participantes." });
    }
  });

  // Resumen ligero de mensajes recientes (sin contenido completo) para el globo de no leídos
  app.get("/api/community/unread-summary", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const sinceIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

      const { data: rows, error } = await dbClient
        .from("community_posts")
        .select("id, channel_key, author_id, created_at")
        .gte("created_at", sinceIso)
        .order("created_at", { ascending: false })
        .limit(150);

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any).code || "");
        if (code === "42P01" || msg.includes("community_posts") || msg.includes("does not exist")) {
          return res.json({ recentMessages: [], migrationPending: true });
        }
        throw error;
      }

      const recentMessages = (rows || []).filter((r: any) =>
        isUserAllowedInChatChannel(req.authUser!, String(r?.channel_key || ""))
      );
      return res.json({ recentMessages, migrationPending: false });
    } catch (error: any) {
      console.error("Error cargando resumen de chat:", error);
      return res.status(500).json({ error: "No se pudo verificar mensajes no leídos." });
    }
  });

  // Subida segura de archivo adjunto en el chat de grupo (máx 8 MB)
  app.post("/api/community/upload", apiLimiter, requireAuth, upload.single("file"), async (req: AuthenticatedRequest, res) => {
    try {
      const channelKey = typeof req.body?.channel_key === "string" ? req.body.channel_key.trim() : "general";
      if (!VALID_CHAT_CHANNELS.has(channelKey) || !isUserAllowedInChatChannel(req.authUser!, channelKey)) {
        return res.status(403).json({ error: "No tienes permiso para subir archivos a esta sala." });
      }
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: "Selecciona un archivo válido para adjuntar." });
      }
      if (file.size > CHAT_ATTACHMENT_MAX_BYTES) {
        return res.status(400).json({ error: "El archivo supera el límite de 8 MB para el chat." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({ error: "El almacenamiento de archivos del servidor no está configurado." });
      }

      const supabaseAdmin = getSupabaseAdmin();
      const baseName = path.basename(file.originalname || "archivo").slice(0, 140);
      const safeName = baseName.replace(/[^a-zA-Z0-9._-]/g, "_") || "archivo";
      const storagePath = `community/${channelKey}/${req.authUser!.id}/${Date.now()}_${safeName}`;

      let targetBucket = "community-attachments";
      let uploadRes = await supabaseAdmin.storage
        .from(targetBucket)
        .upload(storagePath, file.buffer, {
          contentType: file.mimetype || "application/octet-stream",
          upsert: false,
        });

      if (uploadRes.error && /bucket/i.test(uploadRes.error.message || "")) {
        const createRes = await supabaseAdmin.storage.createBucket(targetBucket, {
          public: false,
          fileSizeLimit: CHAT_ATTACHMENT_MAX_BYTES,
        });
        if (!createRes.error || /already exists/i.test(createRes.error.message || "")) {
          uploadRes = await supabaseAdmin.storage
            .from(targetBucket)
            .upload(storagePath, file.buffer, {
              contentType: file.mimetype || "application/octet-stream",
              upsert: false,
            });
        }
      }

      if (uploadRes.error) {
        targetBucket = "student-attachments";
        uploadRes = await supabaseAdmin.storage
          .from(targetBucket)
          .upload(storagePath, file.buffer, {
            contentType: file.mimetype || "application/octet-stream",
            upsert: false,
          });
      }

      if (uploadRes.error) {
        throw uploadRes.error;
      }

      return res.json({
        success: true,
        attachment_url: `community-storage://${targetBucket}/${storagePath}`,
        attachment_name: baseName,
        attachment_mime: file.mimetype || "application/octet-stream",
        attachment_size: file.size,
      });
    } catch (error: any) {
      console.error("Error subiendo archivo al chat:", error);
      return res.status(500).json({ error: error?.message || "No se pudo subir el archivo." });
    }
  });

  // Descarga / firma temporal segura de adjuntos compartidos en la sala permitida
  app.get("/api/community/attachment", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const channelKey = typeof req.query.channel_key === "string" ? req.query.channel_key.trim() : "";
      const ref = typeof req.query.ref === "string" ? req.query.ref.trim() : "";
      if (!VALID_CHAT_CHANNELS.has(channelKey) || !isUserAllowedInChatChannel(req.authUser!, channelKey)) {
        return res.status(403).json({ error: "No tienes acceso a esta sala." });
      }
      const parsed = parseCommunityStorageRef(ref, channelKey);
      if (!parsed) {
        return res.status(400).json({ error: "Referencia de archivo inválida." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({ error: "No es posible generar enlace temporal." });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const { data, error } = await supabaseAdmin.storage
        .from(parsed.bucket)
        .createSignedUrl(parsed.storagePath, 180);

      if (error || !data?.signedUrl) {
        throw error || new Error("No se pudo generar el enlace.");
      }

      return res.json({ signedUrl: data.signedUrl });
    } catch (error: any) {
      console.error("Error firmando adjunto de chat:", error);
      return res.status(500).json({ error: "No se pudo abrir el archivo adjunto." });
    }
  });

  // Respaldo en memoria para mini encuestas de chat si falta ejecutar la migración SQL
  const fallbackPollMetaMap = new Map<string, any>();
  const fallbackPollVotesMap = new Map<string, Map<string, Set<number>>>();

  function parsePollMetaFromPostRow(row: any): any | null {
    if (!row) return null;
    if (row.poll_data && typeof row.poll_data === "object" && Array.isArray(row.poll_data.options)) {
      return row.poll_data;
    }
    const memMeta = row.id ? fallbackPollMetaMap.get(String(row.id)) : null;
    if (memMeta && Array.isArray(memMeta.options)) {
      return memMeta;
    }
    const rawContent = typeof row.content === "string" ? row.content : "";
    const match = rawContent.match(/\[SBL_POLL:(\{[\s\S]*?\})\]/);
    if (match?.[1]) {
      try {
        const parsed = JSON.parse(match[1]);
        if (parsed && Array.isArray(parsed.options)) {
          return parsed;
        }
      } catch {
        // Ignorar marcador corrupto
      }
    }
    return null;
  }

  function stripPollMarker(content: string): string {
    return String(content || "")
      .replace(/\n?\[SBL_POLL:\{[\s\S]*?\}\]/g, "")
      .trim();
  }

  function buildHydratedPollData(
    basePoll: any,
    voteRecords: Array<{ user_id: string; option_index: number }>,
    viewerUserId?: string | null
  ) {
    if (!basePoll || !Array.isArray(basePoll.options)) return null;
    const optionCount = basePoll.options.length;
    const counts = new Array<number>(optionCount).fill(0);
    const voterSet = new Set<string>();
    const viewerVotes = new Set<number>();

    for (const v of voteRecords) {
      const idx = Number(v.option_index);
      if (Number.isInteger(idx) && idx >= 0 && idx < optionCount) {
        counts[idx] += 1;
        if (v.user_id) {
          voterSet.add(String(v.user_id));
          if (viewerUserId && String(v.user_id) === viewerUserId) {
            viewerVotes.add(idx);
          }
        }
      }
    }

    const totalVotes = counts.reduce((acc, n) => acc + n, 0);
    return {
      id: String(basePoll.id || ""),
      question: String(basePoll.question || ""),
      options: basePoll.options.map((opt: any, idx: number) => ({
        index: idx,
        label: String(opt?.label ?? opt ?? `Opción ${idx + 1}`),
        votes: counts[idx],
        voted_by_me: viewerVotes.has(idx),
      })),
      allow_multiple: Boolean(basePoll.allow_multiple),
      is_closed: Boolean(basePoll.is_closed),
      closes_label: basePoll.closes_label ? String(basePoll.closes_label) : null,
      total_votes: totalVotes,
      total_voters: voterSet.size,
      created_by: String(basePoll.created_by || ""),
      created_at: String(basePoll.created_at || new Date().toISOString()),
    };
  }

  async function loadPollVoteRecordsForPosts(
    dbClient: any,
    postIds: string[]
  ): Promise<Map<string, Array<{ user_id: string; option_index: number }>>> {
    const byPost = new Map<string, Array<{ user_id: string; option_index: number }>>();
    if (postIds.length === 0) return byPost;

    let usedFallbackOnly = false;
    try {
      const { data: voteRows, error: voteErr } = await dbClient
        .from("community_poll_votes")
        .select("post_id, user_id, option_index")
        .in("post_id", postIds);

      if (voteErr) {
        const msg = String(voteErr.message || "").toLowerCase();
        const code = String((voteErr as any).code || "");
        if (code === "42P01" || code === "PGRST205" || msg.includes("community_poll_votes") || msg.includes("does not exist")) {
          usedFallbackOnly = true;
        } else {
          console.warn("[Chat Polls] Error consultando votos:", voteErr.message);
        }
      } else {
        for (const r of voteRows || []) {
          const pid = String((r as any).post_id);
          if (!byPost.has(pid)) byPost.set(pid, []);
          byPost.get(pid)!.push({
            user_id: String((r as any).user_id),
            option_index: Number((r as any).option_index),
          });
        }
      }
    } catch {
      usedFallbackOnly = true;
    }

    if (usedFallbackOnly) {
      for (const pid of postIds) {
        const userMap = fallbackPollVotesMap.get(pid);
        if (userMap) {
          const list: Array<{ user_id: string; option_index: number }> = [];
          for (const [uid, optSet] of userMap.entries()) {
            for (const optIdx of optSet.values()) {
              list.push({ user_id: uid, option_index: optIdx });
            }
          }
          byPost.set(pid, list);
        }
      }
    }

    return byPost;
  }

  app.get("/api/community/messages", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const channelKey = typeof req.query.channel_key === "string" ? req.query.channel_key.trim() : "general";
      if (!VALID_CHAT_CHANNELS.has(channelKey)) {
        return res.status(400).json({ error: "Canal inválido." });
      }
      if (!isUserAllowedInChatChannel(req.authUser!, channelKey)) {
        return res.status(403).json({
          error: "Solo puedes acceder al chat de tu año asignado, Muro General y Oración."
        });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: postRows, error } = await dbClient
        .from("community_posts")
        .select("*")
        .eq("channel_key", channelKey)
        .order("created_at", { ascending: false })
        .limit(120);

      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String((error as any).code || "");
        if (code === "42P01" || msg.includes("community_posts") || msg.includes("does not exist")) {
          return res.json({ messages: [], commentsByPost: {}, migrationPending: true });
        }
        throw error;
      }

      const chronological = ([...(postRows || [])] as any[]).reverse();
      const commentsByPost: Record<string, any[]> = {};

      if (chronological.length > 0) {
        const ids = chronological.map((p) => p.id);
        const { data: commentRows } = await dbClient
          .from("community_comments")
          .select("*")
          .in("post_id", ids)
          .order("created_at", { ascending: true });

        (commentRows || []).forEach((c: any) => {
          if (!commentsByPost[c.post_id]) commentsByPost[c.post_id] = [];
          commentsByPost[c.post_id].push(c);
        });

        // Hidratar mini encuestas de coordinación si existen mensajes con encuesta
        const pollPostIds = chronological
          .filter((p) => Boolean(parsePollMetaFromPostRow(p)))
          .map((p) => String(p.id));

        const votesMap = await loadPollVoteRecordsForPosts(dbClient, pollPostIds);

        for (let i = 0; i < chronological.length; i++) {
          const row = chronological[i];
          const basePoll = parsePollMetaFromPostRow(row);
          if (basePoll) {
            const hydrated = buildHydratedPollData(
              basePoll,
              votesMap.get(String(row.id)) || [],
              req.authUser!.id
            );
            chronological[i] = {
              ...row,
              content: stripPollMarker(row.content),
              poll_data: hydrated,
            };
          }
        }
      }

      return res.json({
        messages: chronological,
        commentsByPost,
        migrationPending: false,
      });
    } catch (error: any) {
      console.error("Error cargando mensajes de comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo cargar el chat del grupo." });
    }
  });

  app.post("/api/community/messages", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const channelKey = typeof body.channel_key === "string" ? body.channel_key.trim() : "general";
      let content = typeof body.content === "string" ? body.content.trim().slice(0, 2000) : "";
      const category = typeof body.category === "string" && VALID_CHAT_CATEGORIES.has(body.category)
        ? body.category
        : channelKey === "prayer"
          ? "prayer"
          : "question";
      const moduleName = typeof body.module_name === "string" ? body.module_name.trim().slice(0, 140) : "";
      const replyToId = typeof body.reply_to_id === "string" && UUID_REGEX.test(body.reply_to_id) ? body.reply_to_id : null;
      const replyToAuthor = typeof body.reply_to_author === "string" ? body.reply_to_author.trim().slice(0, 100) : null;
      const replyToPreview = typeof body.reply_to_preview === "string" ? body.reply_to_preview.trim().slice(0, 160) : null;
      const rawMentionIds: unknown[] = Array.isArray(body.mentioned_user_ids) ? body.mentioned_user_ids : [];
      const mentionedUserIds: string[] = Array.from(
        new Set<string>(
          rawMentionIds
            .filter((id: unknown): id is string => typeof id === "string" && UUID_REGEX.test(id) && id !== req.authUser!.id)
        )
      ).slice(0, 5);

      // Validación opcional de mini encuesta de coordinación
      let initialPollData: any = null;
      if (body.poll && typeof body.poll === "object") {
        const question = typeof body.poll.question === "string" ? body.poll.question.trim().slice(0, 200) : "";
        const rawOpts: unknown[] = Array.isArray(body.poll.options) ? body.poll.options : [];
        const uniqueOpts: string[] = [];
        const seenLower = new Set<string>();
        for (const item of rawOpts) {
          if (typeof item !== "string") continue;
          const cleanOpt = item.trim().slice(0, 80);
          if (!cleanOpt) continue;
          const lower = cleanOpt.toLowerCase();
          if (seenLower.has(lower)) continue;
          seenLower.add(lower);
          uniqueOpts.push(cleanOpt);
          if (uniqueOpts.length >= 6) break;
        }
        if (question.length < 3) {
          return res.status(400).json({ error: "La pregunta de la encuesta debe tener al menos 3 caracteres." });
        }
        if (uniqueOpts.length < 2) {
          return res.status(400).json({ error: "Agrega al menos 2 opciones distintas para la encuesta." });
        }
        const closesLabel =
          typeof body.poll.closes_label === "string" && body.poll.closes_label.trim()
            ? body.poll.closes_label.trim().slice(0, 60)
            : null;
        initialPollData = {
          id: crypto.randomUUID(),
          question,
          options: uniqueOpts.map((label, idx) => ({
            index: idx,
            label,
            votes: 0,
            voted_by_me: false,
          })),
          allow_multiple: Boolean(body.poll.allow_multiple),
          is_closed: false,
          closes_label: closesLabel,
          total_votes: 0,
          total_voters: 0,
          created_by: req.authUser!.id,
          created_at: new Date().toISOString(),
        };
        if (!content) {
          content = `Encuesta rápida: ${question}`.slice(0, 2000);
        }
      }

      // Adjunto opcional: referencia segura en Supabase Storage o enlace https:// / http://
      const storageRef = parseCommunityStorageRef(body.attachment_url, channelKey);
      const safeWebUrl = storageRef ? null : sanitizeSafeWebUrl(body.attachment_url);
      const validAttachmentUrl = storageRef
        ? `community-storage://${storageRef.bucket}/${storageRef.storagePath}`
        : safeWebUrl;
      const attachmentName = validAttachmentUrl && typeof body.attachment_name === "string"
        ? body.attachment_name.trim().slice(0, 140)
        : safeWebUrl
          ? safeWebUrl
          : null;
      const attachmentMime = validAttachmentUrl && typeof body.attachment_mime === "string"
        ? body.attachment_mime.trim().slice(0, 100)
        : safeWebUrl
          ? "text/uri-list"
          : null;
      const attachmentSize =
        validAttachmentUrl && typeof body.attachment_size === "number" && Number.isFinite(body.attachment_size)
          ? Math.max(0, Math.min(CHAT_ATTACHMENT_MAX_BYTES, Math.round(body.attachment_size)))
          : null;

      if (!VALID_CHAT_CHANNELS.has(channelKey)) {
        return res.status(400).json({ error: "Canal de chat inválido." });
      }
      if (!isUserAllowedInChatChannel(req.authUser!, channelKey)) {
        return res.status(403).json({
          error: "Solo puedes escribir en el chat de tu año asignado, Muro General y Oración."
        });
      }
      if (!content && !validAttachmentUrl && !initialPollData) {
        return res.status(400).json({ error: "Escribe un mensaje, adjunta un archivo/enlace o crea una encuesta antes de enviar." });
      }
      if (!content && validAttachmentUrl) {
        content = storageRef ? "Compartió un archivo" : "Compartió un enlace";
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      // Si responde citando un mensaje existente, identificar al autor original para notificarlo
      let repliedAuthorId: string | null = null;
      if (replyToId) {
        const { data: parentRow } = await dbClient
          .from("community_posts")
          .select("author_id")
          .eq("id", replyToId)
          .maybeSingle();
        if (parentRow?.author_id && parentRow.author_id !== req.authUser!.id) {
          repliedAuthorId = String(parentRow.author_id);
        }
      }

      const titleSnippet = content.length > 70 ? `${content.slice(0, 67)}...` : content;
      const fullInsert: Record<string, any> = {
        channel_key: channelKey,
        module_name: moduleName || null,
        category,
        title: titleSnippet,
        content,
        author_id: req.authUser!.id,
        author_name: req.authUser!.full_name || "Estudiante",
        author_role: req.authUser!.role,
        is_pinned: false,
        reply_to_id: replyToId,
        reply_to_author: replyToAuthor,
        reply_to_preview: replyToPreview,
        mentioned_user_ids: mentionedUserIds.length > 0 ? mentionedUserIds : null,
        attachment_url: validAttachmentUrl || null,
        attachment_name: attachmentName || null,
        attachment_mime: attachmentMime || null,
        attachment_size: attachmentSize,
        poll_data: initialPollData,
      };

      let { data, error } = await dbClient
        .from("community_posts")
        .insert([fullInsert])
        .select()
        .single();

      // Reintento progresivo si faltan columnas de menciones, adjuntos o encuestas
      if (error && extractMissingColumnName(error)) {
        const missingFirst = extractMissingColumnName(error);
        const fallbackWithoutNewCols = { ...fullInsert };
        if (missingFirst === "poll_data") {
          delete fallbackWithoutNewCols.poll_data;
        } else {
          delete fallbackWithoutNewCols.mentioned_user_ids;
          delete fallbackWithoutNewCols.attachment_url;
          delete fallbackWithoutNewCols.attachment_name;
          delete fallbackWithoutNewCols.attachment_mime;
          delete fallbackWithoutNewCols.attachment_size;
          delete fallbackWithoutNewCols.poll_data;
        }

        let fallbackContent = content;
        if (validAttachmentUrl && !Object.prototype.hasOwnProperty.call(fallbackWithoutNewCols, "attachment_url")) {
          const mediaMeta = JSON.stringify({
            u: validAttachmentUrl,
            n: attachmentName || "Adjunto",
            m: attachmentMime || "application/octet-stream",
            s: attachmentSize || 0,
          });
          fallbackContent = `${fallbackContent}\n[SBL_MEDIA:${mediaMeta}]`;
        }
        if (initialPollData && !Object.prototype.hasOwnProperty.call(fallbackWithoutNewCols, "poll_data")) {
          fallbackContent = `${fallbackContent}\n[SBL_POLL:${JSON.stringify(initialPollData)}]`;
        }
        fallbackWithoutNewCols.content = fallbackContent.slice(0, 2000);

        const retry1 = await dbClient.from("community_posts").insert([fallbackWithoutNewCols]).select().single();
        data = retry1.data;
        error = retry1.error;

        if (error && extractMissingColumnName(error)) {
          let legacyContent = content;
          if (validAttachmentUrl) {
            const mediaMeta = JSON.stringify({
              u: validAttachmentUrl,
              n: attachmentName || "Adjunto",
              m: attachmentMime || "application/octet-stream",
              s: attachmentSize || 0,
            });
            legacyContent = `${legacyContent}\n[SBL_MEDIA:${mediaMeta}]`;
          }
          if (initialPollData) {
            legacyContent = `${legacyContent}\n[SBL_POLL:${JSON.stringify(initialPollData)}]`;
          }
          const legacyInsert = {
            channel_key: channelKey,
            module_name: moduleName || null,
            category,
            title: titleSnippet,
            content: legacyContent.slice(0, 2000),
            author_id: req.authUser!.id,
            author_name: req.authUser!.full_name || "Estudiante",
            author_role: req.authUser!.role,
            is_pinned: false,
          };
          const retry2 = await dbClient.from("community_posts").insert([legacyInsert]).select().single();
          data = retry2.data;
          error = retry2.error;
        }
      }

      if (error) throw error;

      if (data?.id && initialPollData) {
        fallbackPollMetaMap.set(String(data.id), initialPollData);
      }

      const senderName = req.authUser!.full_name || "Un compañero";
      const channelLabel = CHAT_CHANNEL_LABELS[channelKey] || channelKey;
      const cleanDisplayContent = stripPollMarker(content);
      const snippet = cleanDisplayContent.length > 180 ? `${cleanDisplayContent.slice(0, 177)}...` : cleanDisplayContent;

      // Mantener menciones, adjuntos y encuesta en el payload emitido aunque falte alguna columna en DB
      const outboundMessage = data
        ? {
            ...data,
            content: stripPollMarker(data.content || cleanDisplayContent),
            mentioned_user_ids: (data as any).mentioned_user_ids ?? (mentionedUserIds.length > 0 ? mentionedUserIds : null),
            attachment_url: (data as any).attachment_url ?? (validAttachmentUrl || null),
            attachment_name: (data as any).attachment_name ?? (attachmentName || null),
            attachment_mime: (data as any).attachment_mime ?? (attachmentMime || null),
            attachment_size: (data as any).attachment_size ?? attachmentSize,
            poll_data: (data as any).poll_data ?? initialPollData,
          }
        : data;

      if (outboundMessage) {
        broadcastToChatChannel(channelKey, {
          type: "chat:message:created",
          channelKey,
          message: outboundMessage,
        });
        notifyGlobalUnreadBadges(channelKey, {
          messageId: String(outboundMessage.id || ""),
          authorId: req.authUser!.id,
          created_at: String(outboundMessage.created_at || new Date().toISOString()),
        });
      }

      // Notificaciones dirigidas por WebSocket y Correo (evento real, tope 5 usuarios, nunca al remitente)
      const notifyTargets = new Map<string, "mention" | "reply">();
      for (const uid of mentionedUserIds) {
        if (uid !== req.authUser!.id) notifyTargets.set(uid, "mention");
      }
      if (repliedAuthorId && repliedAuthorId !== req.authUser!.id) {
        // 'reply' tiene precedencia informativa si además lo citaron directamente
        notifyTargets.set(repliedAuthorId, "reply");
      }

      const pushPreview = initialPollData?.question
        ? `Encuesta: ${initialPollData.question}`
        : snippet || (attachmentName ? `Archivo adjunto: ${attachmentName}` : "Nuevo mensaje en el Chat del Seminario.");
      const pushPromises: Array<Promise<any>> = [];

      let emailNotifiedCount = 0;
      let mentionedOrRepliedIds: string[] = [];
      if (notifyTargets.size > 0 && outboundMessage?.id) {
        const targetIds = Array.from(notifyTargets.keys()).slice(0, 5);
        mentionedOrRepliedIds = targetIds;
        for (const uid of targetIds) {
          const kind = notifyTargets.get(uid)!;
          notifyUserSessionsWs(uid, {
            type: "chat:mention:notify",
            channelKey,
            channelLabel,
            messageId: outboundMessage.id,
            senderName,
            kind,
            preview: snippet,
          });
        }

        // Enviar correos en servidor (sin exponer correos electrónicos a otros estudiantes)
        try {
          const emailLookupClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : dbClient;
          const { data: targetProfiles } = await emailLookupClient
            .from("profiles")
            .select("id, full_name, email")
            .in("id", targetIds);

          const emailPromises = (targetProfiles || []).map(async (tp: any) => {
            if (!tp?.email) return false;
            const kind = notifyTargets.get(tp.id) || "mention";
            const subjectLine =
              kind === "reply"
                ? `[SBL Comunidad] ${senderName} respondió a tu mensaje en ${channelLabel}`
                : `[SBL Comunidad] ${senderName} te mencionó en ${channelLabel}`;
            const bodyText =
              kind === "reply"
                ? `Hola ${tp.full_name || ""},\n\n${senderName} respondió citando tu mensaje en la sala "${channelLabel}" del Seminario Bíblico Logos:\n\n"${snippet}"\n\nIngresa al Portal de Alumnos en la pestaña Comunidad para leer la respuesta completa y continuar la conversación.`
                : `Hola ${tp.full_name || ""},\n\n${senderName} te mencionó en la sala "${channelLabel}" del Seminario Bíblico Logos:\n\n"${snippet}"\n\nIngresa al Portal de Alumnos en la pestaña Comunidad para responder.`;

            const resEmail = await sendServerEmailJS({
              senderId: req.authUser!.id,
              recipientEmail: tp.email,
              recipientName: tp.full_name || "Estudiante",
              eventType: `chat_${kind}`,
              subject: subjectLine,
              message: bodyText,
            });
            return resEmail.sent;
          });

          const settled = await Promise.all(emailPromises);
          emailNotifiedCount = settled.filter(Boolean).length;
        } catch (emailErr) {
          console.warn("[Chat Notify Email] Error no bloqueante:", emailErr);
        }

        // Enviar notificación Push PWA prioritaria a usuarios mencionados o citados
        pushPromises.push(
          dispatchWebPushNotifications({
            title: `${senderName} en ${channelLabel}`,
            body: pushPreview,
            tab: "community",
            tag: `sbl-chat-mention-${channelKey}`,
            preferenceKey: "chat",
            targetUserIds: targetIds,
            excludeUserId: req.authUser!.id,
          }).catch(() => {})
        );
      }

      // Enviar notificación Push PWA al resto de integrantes suscritos de la sala (respetando cohorte)
      if (outboundMessage?.id) {
        const channelYearMatch = channelKey.match(/^year_([1-6])$/);
        const channelTargetYear = channelYearMatch ? Number(channelYearMatch[1]) : null;
        pushPromises.push(
          dispatchWebPushNotifications({
            title: `${senderName} · ${channelLabel}`,
            body: pushPreview,
            tab: "community",
            tag: `sbl-chat-${channelKey}`,
            preferenceKey: "chat",
            targetYearLevel: channelTargetYear,
            excludeUserId: req.authUser!.id,
            excludeUserIds: mentionedOrRepliedIds,
          }).catch(() => {})
        );
      }

      if (pushPromises.length > 0) {
        await Promise.allSettled(pushPromises);
      }

      return res.status(201).json({
        success: true,
        message: outboundMessage,
        notifiedCount: notifyTargets.size,
        emailNotifiedCount,
      });
    } catch (error: any) {
      console.error("Error enviando mensaje a comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo enviar el mensaje." });
    }
  });

  // Notificaciones por correo disparadas estrictamente por eventos de staff (Notas / Solicitudes)
  app.post("/api/notifications/event-email", apiLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
      const eventType = typeof body.eventType === "string" ? body.eventType.trim() : "";
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 160) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";

      const ALLOWED_STAFF_EMAIL_EVENTS = new Set([
        "request_status",
        "request_update",
        "grade_published",
        "grade_posted",
        "announcement",
        "reminder",
      ]);

      if (!UUID_REGEX.test(targetUserId)) {
        return res.status(400).json({ error: "Identificador de destinatario inválido." });
      }
      if (!ALLOWED_STAFF_EMAIL_EVENTS.has(eventType)) {
        return res.status(400).json({ error: "Tipo de notificación no válido." });
      }
      if (!subject || !message) {
        return res.status(400).json({ error: "Asunto y mensaje son obligatorios." });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: profile, error: profErr } = await dbClient
        .from("profiles")
        .select("id, full_name, email")
        .eq("id", targetUserId)
        .maybeSingle();

      if (profErr) throw profErr;
      if (!profile?.email) {
        return res.json({ sent: false, reason: "NO_RECIPIENT_EMAIL" });
      }

      const emailResult = await sendServerEmailJS({
        senderId: req.authUser!.id,
        recipientEmail: profile.email,
        recipientName: profile.full_name || "Estudiante",
        eventType,
        subject,
        message,
      });

      // Notificación Push PWA en segundo plano para el estudiante destinatario (notas / solicitudes)
      await dispatchWebPushNotifications({
        title: subject,
        body: message.slice(0, 180),
        tab: eventType.startsWith("grade") ? "my_grades" : eventType.startsWith("request") ? "requests" : "announcements",
        tag: `sbl-${eventType}-${targetUserId}`,
        preferenceKey: eventType === "announcement" || eventType === "reminder" ? "announcements" : "academic",
        targetUserIds: [targetUserId],
      }).catch(() => {});

      if (emailResult.sent) {
        return res.json({ sent: true });
      }

      // Solo al staff (teacher/admin) se le devuelve fallbackRecipient para usar @emailjs/browser si falta EMAILJS_PRIVATE_KEY
      return res.json({
        sent: false,
        reason: emailResult.reason || "SERVER_FALLBACK_NEEDED",
        fallbackRecipient: {
          full_name: profile.full_name || "Estudiante",
          email: profile.email,
        },
      });
    } catch (error: any) {
      console.error("Error en /api/notifications/event-email:", error);
      return res.status(500).json({ error: "No se pudo procesar la notificación por correo." });
    }
  });

  // Recordatorio masivo manual disparado únicamente por docentes o administradores (cero cron)
  app.post("/api/staff/mass-reminder-email", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const rawIds = Array.isArray(body.studentIds) ? body.studentIds : [];
      const uniqueIds: string[] = Array.from(
        new Set<string>(rawIds.filter((id: unknown): id is string => typeof id === "string" && UUID_REGEX.test(id)))
      ).slice(0, 150);
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 160) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 2500) : "";
      const publishAnnouncement = Boolean(body.publishAnnouncement);

      if (uniqueIds.length === 0) {
        return res.status(400).json({ error: "Selecciona al menos un estudiante válido." });
      }
      if (!subject || subject.length < 3 || !message || message.length < 8) {
        return res.status(400).json({ error: "Completa un asunto (mín. 3 caracteres) y un mensaje (mín. 8 caracteres)." });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: targets, error: lookupErr } = await dbClient
        .from("profiles")
        .select("id, full_name, email, role")
        .in("id", uniqueIds);

      if (lookupErr) throw lookupErr;

      const validRecipients = (targets || []).filter(
        (p: any) =>
          String(p?.role || "").toLowerCase() === "student" &&
          typeof p?.email === "string" &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())
      );

      let sentCount = 0;
      let skippedWithoutEmail = uniqueIds.length - validRecipients.length;
      const fallbackRecipients: Array<{ id: string; full_name: string; email: string }> = [];

      for (const recipient of validRecipients as any[]) {
        const cleanEmail = recipient.email.trim().toLowerCase();
        const emailResult = await sendServerEmailJS({
          senderId: req.authUser!.id,
          recipientEmail: cleanEmail,
          recipientName: recipient.full_name || "Estudiante",
          eventType: "mass_reminder",
          subject,
          message,
        });

        if (emailResult.sent) {
          sentCount += 1;
        } else {
          fallbackRecipients.push({
            id: recipient.id,
            full_name: recipient.full_name || "Estudiante",
            email: cleanEmail,
          });
        }
      }

      if (publishAnnouncement) {
        try {
          await dbClient.from("announcements").insert([
            {
              title: subject,
              content: message,
              type: "reminder",
              author: req.authUser!.full_name || "Docente SBL",
              target_type: "all",
              target_id: null,
            },
          ]);
        } catch {
          // No bloquear si falla copia interna
        }
      }

      if (body.sendPush !== false) {
        await dispatchWebPushNotifications({
          title: subject,
          body: message.slice(0, 180),
          tab: "announcements",
          tag: "sbl-mass-reminder",
          preferenceKey: "announcements",
          targetUserIds: uniqueIds,
        }).catch(() => {});
      }

      return res.json({
        success: true,
        sentCount,
        skippedWithoutEmail: Math.max(0, skippedWithoutEmail),
        fallbackRecipients,
      });
    } catch (error: any) {
      console.error("Error en /api/staff/mass-reminder-email:", error);
      return res.status(500).json({ error: error?.message || "No se pudo procesar el recordatorio masivo." });
    }
  });

  app.patch("/api/community/messages/:id/pin", requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const messageId = String(req.params.id || "");
      if (!UUID_REGEX.test(messageId)) {
        return res.status(400).json({ error: "Identificador de mensaje inválido." });
      }
      const isPinned = Boolean(req.body?.is_pinned);
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data, error } = await dbClient
        .from("community_posts")
        .update({ is_pinned: isPinned })
        .eq("id", messageId)
        .select()
        .single();

      if (error) throw error;

      if (data) {
        broadcastToChatChannel(data.channel_key, {
          type: "chat:message:pinned",
          channelKey: data.channel_key,
          messageId: data.id,
          is_pinned: data.is_pinned,
        });
      }

      return res.json({ success: true, message: data });
    } catch (error: any) {
      console.error("Error fijando mensaje en comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el mensaje fijado." });
    }
  });

  app.delete("/api/community/messages/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const messageId = String(req.params.id || "");
      if (!UUID_REGEX.test(messageId)) {
        return res.status(400).json({ error: "Identificador de mensaje inválido." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: existing, error: fetchErr } = await dbClient
        .from("community_posts")
        .select("id, author_id, channel_key")
        .eq("id", messageId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) {
        return res.status(404).json({ error: "Mensaje no encontrado." });
      }

      const isStaff = req.authUser!.role === "teacher" || req.authUser!.role === "admin";
      if (!isStaff && existing.author_id !== req.authUser!.id) {
        return res.status(403).json({ error: "Solo puedes eliminar tus propios mensajes." });
      }

      const { error: delErr } = await dbClient
        .from("community_posts")
        .delete()
        .eq("id", messageId);

      if (delErr) throw delErr;

      broadcastToChatChannel(existing.channel_key, {
        type: "chat:message:deleted",
        channelKey: existing.channel_key,
        messageId,
      });

      return res.json({ success: true });
    } catch (error: any) {
      console.error("Error eliminando mensaje de comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar el mensaje." });
    }
  });

  app.post("/api/community/polls/:postId/vote", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const postId = String(req.params.postId || "").trim();
      if (!UUID_REGEX.test(postId)) {
        return res.status(400).json({ error: "Identificador de encuesta inválido." });
      }
      const optionIndex = Number(req.body?.optionIndex);
      if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= 6) {
        return res.status(400).json({ error: "Opción de voto inválida." });
      }

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: postRow, error: postErr } = await dbClient
        .from("community_posts")
        .select("*")
        .eq("id", postId)
        .maybeSingle();

      if (postErr) throw postErr;
      if (!postRow) {
        return res.status(404).json({ error: "Encuesta no encontrada." });
      }
      if (!isUserAllowedInChatChannel(req.authUser!, String(postRow.channel_key || ""))) {
        return res.status(403).json({ error: "No tienes acceso a esta sala del chat." });
      }

      const basePoll = parsePollMetaFromPostRow(postRow);
      if (!basePoll) {
        return res.status(400).json({ error: "Este mensaje no contiene una encuesta activa." });
      }
      if (basePoll.is_closed) {
        return res.status(400).json({ error: "Esta encuesta ya fue cerrada." });
      }
      if (optionIndex >= basePoll.options.length) {
        return res.status(400).json({ error: "La opción seleccionada no existe." });
      }

      const userId = req.authUser!.id;
      let useFallbackStore = false;

      try {
        const { data: existingVotes, error: existingErr } = await dbClient
          .from("community_poll_votes")
          .select("id, option_index")
          .eq("post_id", postId)
          .eq("user_id", userId);

        if (existingErr) {
          const msg = String(existingErr.message || "").toLowerCase();
          const code = String((existingErr as any).code || "");
          if (code === "42P01" || code === "PGRST205" || msg.includes("community_poll_votes") || msg.includes("does not exist")) {
            useFallbackStore = true;
          } else {
            throw existingErr;
          }
        } else {
          const currentSet = new Set<number>((existingVotes || []).map((v: any) => Number(v.option_index)));
          if (basePoll.allow_multiple) {
            if (currentSet.has(optionIndex)) {
              await dbClient
                .from("community_poll_votes")
                .delete()
                .eq("post_id", postId)
                .eq("user_id", userId)
                .eq("option_index", optionIndex);
            } else {
              await dbClient
                .from("community_poll_votes")
                .insert([{ post_id: postId, user_id: userId, option_index: optionIndex }]);
            }
          } else {
            const alreadyVotedSame = currentSet.has(optionIndex);
            if (currentSet.size > 0) {
              await dbClient
                .from("community_poll_votes")
                .delete()
                .eq("post_id", postId)
                .eq("user_id", userId);
            }
            if (!alreadyVotedSame) {
              await dbClient
                .from("community_poll_votes")
                .insert([{ post_id: postId, user_id: userId, option_index: optionIndex }]);
            }
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || "").toLowerCase();
        if (msg.includes("community_poll_votes") || msg.includes("does not exist")) {
          useFallbackStore = true;
        } else {
          throw err;
        }
      }

      if (useFallbackStore) {
        if (!fallbackPollVotesMap.has(postId)) {
          fallbackPollVotesMap.set(postId, new Map());
        }
        const postUsers = fallbackPollVotesMap.get(postId)!;
        const userSet = postUsers.get(userId) || new Set<number>();
        if (basePoll.allow_multiple) {
          if (userSet.has(optionIndex)) userSet.delete(optionIndex);
          else userSet.add(optionIndex);
        } else {
          const same = userSet.has(optionIndex);
          userSet.clear();
          if (!same) userSet.add(optionIndex);
        }
        postUsers.set(userId, userSet);
      }

      const votesMap = await loadPollVoteRecordsForPosts(dbClient, [postId]);
      const voteList = votesMap.get(postId) || [];
      const pollForCaller = buildHydratedPollData(basePoll, voteList, userId);
      const pollForBroadcast = buildHydratedPollData(basePoll, voteList, null);

      broadcastToChatChannel(String(postRow.channel_key), {
        type: "chat:poll:updated",
        channelKey: String(postRow.channel_key),
        postId,
        pollData: pollForBroadcast,
      });

      return res.json({ success: true, pollData: pollForCaller });
    } catch (error: any) {
      console.error("Error registrando voto en encuesta de chat:", error);
      return res.status(500).json({ error: error?.message || "No se pudo registrar tu voto." });
    }
  });

  app.patch("/api/community/polls/:postId/close", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const postId = String(req.params.postId || "").trim();
      if (!UUID_REGEX.test(postId)) {
        return res.status(400).json({ error: "Identificador de encuesta inválido." });
      }
      const isClosed = Boolean(req.body?.is_closed);

      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);

      const { data: postRow, error: postErr } = await dbClient
        .from("community_posts")
        .select("*")
        .eq("id", postId)
        .maybeSingle();

      if (postErr) throw postErr;
      if (!postRow) {
        return res.status(404).json({ error: "Encuesta no encontrada." });
      }

      const isStaff = req.authUser!.role === "teacher" || req.authUser!.role === "admin";
      if (!isStaff && String(postRow.author_id) !== req.authUser!.id) {
        return res.status(403).json({ error: "Solo el autor de la encuesta o un docente/admin puede cerrarla." });
      }

      const basePoll = parsePollMetaFromPostRow(postRow);
      if (!basePoll) {
        return res.status(400).json({ error: "El mensaje no contiene una encuesta." });
      }

      const nextBasePoll = { ...basePoll, is_closed: isClosed };
      fallbackPollMetaMap.set(postId, nextBasePoll);

      const { error: updErr } = await dbClient
        .from("community_posts")
        .update({ poll_data: nextBasePoll })
        .eq("id", postId);

      if (updErr && extractMissingColumnName(updErr)) {
        const cleanTxt = stripPollMarker(postRow.content || "");
        const updatedContent = `${cleanTxt}\n[SBL_POLL:${JSON.stringify(nextBasePoll)}]`.slice(0, 2000);
        await dbClient
          .from("community_posts")
          .update({ content: updatedContent })
          .eq("id", postId);
      } else if (updErr) {
        throw updErr;
      }

      const votesMap = await loadPollVoteRecordsForPosts(dbClient, [postId]);
      const voteList = votesMap.get(postId) || [];
      const pollForCaller = buildHydratedPollData(nextBasePoll, voteList, req.authUser!.id);
      const pollForBroadcast = buildHydratedPollData(nextBasePoll, voteList, null);

      broadcastToChatChannel(String(postRow.channel_key), {
        type: "chat:poll:updated",
        channelKey: String(postRow.channel_key),
        postId,
        pollData: pollForBroadcast,
      });

      return res.json({ success: true, pollData: pollForCaller });
    } catch (error: any) {
      console.error("Error cerrando encuesta de chat:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el estado de la encuesta." });
    }
  });

  // --- CALENDARIO, WEB PUSH, CUADERNO BÍBLICO, PASTORAL, ORACIÓN, ROTACIÓN Y BECAS: registrados en server/routes/* ---

  // Error handler global para devolver JSON limpio en rutas de API (ANTES de Vite)
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    console.error("Error no manejado en el servidor:", err);
    if (req.path.startsWith('/api/')) {
      if (err?.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: "El archivo excede el límite máximo permitido de 25 MB." });
      }
      const status = typeof err?.status === 'number' ? err.status : 500;
      const safeMessage = status >= 400 && status < 500
        ? (err.message || "Solicitud inválida.")
        : "Error interno del servidor.";
      res.status(status).json({ error: safeMessage });
    } else {
      next(err);
    }
  });

  // --- VITE MIDDLEWARE / ESTÁTICOS (solo en servidor Node tradicional; Vercel sirve dist/ desde CDN) ---
  if (mountStaticAndVite && !process.env.VERCEL && !process.env.VERCEL_ENV) {
    if (process.env.NODE_ENV !== "production") {
      // tsx define globalThis.__dirname = '.' en ESM, lo que rompe createRequire(__dirname) en plugins ESM como vite-plugin-pwa
      if (typeof (globalThis as any).__dirname === "string" && !path.isAbsolute((globalThis as any).__dirname)) {
        delete (globalThis as any).__dirname;
      }
      const vitePkg = "vite";
      const { createServer: createViteServer } = await import(vitePkg);
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: "spa",
      });

      // Con HMR deshabilitado, evitamos que @vite/client abra WebSockets que fallan tras proxy reverso
      app.get("/@vite/client", async (_req, res, next) => {
        try {
          const result = await vite.transformRequest("/@vite/client");
          if (!result?.code) return next();
          const patchedCode = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\([\s\S]*?\nlet willUnload = false;/,
            `const transport = normalizeModuleRunnerTransport({
  async connect() {},
  async disconnect() {},
  send() {},
});
let willUnload = false;`
          );
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.send(patchedCode);
        } catch (err) {
          next(err);
        }
      });

      app.use(vite.middlewares);
    } else {
      // Servir archivos estáticos en producción standalone
      app.use(express.static(path.join(__dirname, "dist")));
      app.use((req, res) => {
        res.sendFile(path.join(__dirname, "dist", "index.html"));
      });
    }
  }

  const attachCommunityWebSockets = (httpServer: http.Server) => {
    const wss = new WebSocketServer({ noServer: true });

    httpServer.on("upgrade", (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || "/", "http://localhost");
      if (reqUrl.pathname !== "/ws/community") {
        socket.destroy();
        return;
      }

      const origin = request.headers.origin;
      if (origin) {
        const originUrl = new URL(origin);
        const forwardedHost = (request.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim();
        const hostHeader = forwardedHost || request.headers.host || "";
        const expectedHostname = hostHeader.split(":")[0];
        if (expectedHostname && originUrl.hostname !== expectedHostname) {
          socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
          socket.destroy();
          return;
        }
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", (ws) => {
    let session: ChatClientSession | null = null;

    const authTimeout = setTimeout(() => {
      if (!session && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, "Autenticación requerida.");
      }
    }, 8000);

    ws.on("message", async (raw) => {
      try {
        const parsed = JSON.parse(String(raw || "{}"));
        if (!parsed || typeof parsed !== "object") return;

        if (parsed.type === "auth") {
          const token = typeof parsed.token === "string" ? parsed.token.trim() : "";
          const rawChannel = typeof parsed.channelKey === "string" ? parsed.channelKey : "general";
          const isGlobalBadgeListener = rawChannel === GLOBAL_BADGE_CHANNEL;
          const requestedChannel = isGlobalBadgeListener
            ? GLOBAL_BADGE_CHANNEL
            : VALID_CHAT_CHANNELS.has(rawChannel)
              ? rawChannel
              : "general";

          const verified = await verifyBearerToken(token);
          if (!verified.authUser) {
            ws.close(4001, verified.error || "Sesión inválida.");
            return;
          }
          if (!isGlobalBadgeListener && !isUserAllowedInChatChannel(verified.authUser, requestedChannel)) {
            ws.close(4003, "Solo puedes acceder al chat de tu año asignado.");
            return;
          }

          clearTimeout(authTimeout);
          if (session) {
            chatClients.delete(session);
            broadcastPresence(session.channelKey);
          }

          session = {
            ws,
            user: verified.authUser,
            channelKey: requestedChannel,
          };
          chatClients.add(session);

          ws.send(
            JSON.stringify({
              type: "auth:ok",
              channelKey: requestedChannel,
              onlineUsers: getChannelPresence(requestedChannel),
            })
          );
          broadcastPresence(requestedChannel);
          return;
        }

        if (!session) {
          ws.close(4001, "No autenticado.");
          return;
        }

        if (parsed.type === "channel:join") {
          const nextChannel =
            typeof parsed.channelKey === "string" && VALID_CHAT_CHANNELS.has(parsed.channelKey)
              ? parsed.channelKey
              : null;
          if (!nextChannel || nextChannel === session.channelKey) return;
          if (!isUserAllowedInChatChannel(session.user, nextChannel)) {
            ws.send(
              JSON.stringify({
                type: "channel:error",
                error: "Solo puedes acceder al chat de tu año asignado.",
              })
            );
            return;
          }

          const prevChannel = session.channelKey;
          session.channelKey = nextChannel;
          broadcastPresence(prevChannel);
          broadcastPresence(nextChannel);
          ws.send(
            JSON.stringify({
              type: "channel:joined",
              channelKey: nextChannel,
              onlineUsers: getChannelPresence(nextChannel),
            })
          );
          return;
        }

        if (parsed.type === "chat:typing") {
          const isTyping = Boolean(parsed.isTyping);
          broadcastToChatChannel(
            session.channelKey,
            {
              type: "chat:typing",
              channelKey: session.channelKey,
              userId: session.user.id,
              fullName: session.user.full_name || "Miembro",
              isTyping,
            },
            ws
          );
          return;
        }

        if (parsed.type === "ping") {
          ws.send(JSON.stringify({ type: "pong" }));
        }
      } catch {
        // Ignorar frames malformados
      }
    });

        ws.on("close", () => {
          clearTimeout(authTimeout);
          if (session) {
            const prevChannel = session.channelKey;
            chatClients.delete(session);
            broadcastPresence(prevChannel);
          }
        });
    });
  };

  return { app, attachCommunityWebSockets };
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const { app, attachCommunityWebSockets } = await createExpressApp({ mountStaticAndVite: true });
  const httpServer = http.createServer(app);
  attachCommunityWebSockets(httpServer);

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL && !process.env.VERCEL_ENV) {
  startServer();
}
