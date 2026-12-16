import { useState, useEffect } from 'react';
import { InstitutionalSettings, SiteCmsConfig } from '../types';
import { ACADEMIC_YEAR } from '../config/academic';
import { authFetch } from './authFetch';
import { DEFAULT_SITE_CMS_CONFIG, mergeSiteCmsConfig } from './cmsDefaults';

export const BILLING_END_MONTH_OPTIONS: ReadonlyArray<{
  month: number;
  name: string;
  installments: number;
  label: string;
}> = [
  { month: 3, name: 'Marzo', installments: 1, label: 'Marzo (1 cuota)' },
  { month: 4, name: 'Abril', installments: 2, label: 'Marzo a Abril (2 cuotas)' },
  { month: 5, name: 'Mayo', installments: 3, label: 'Marzo a Mayo (3 cuotas)' },
  { month: 6, name: 'Junio', installments: 4, label: 'Marzo a Junio (4 cuotas)' },
  { month: 7, name: 'Julio', installments: 5, label: 'Marzo a Julio (5 cuotas)' },
  { month: 8, name: 'Agosto', installments: 6, label: 'Marzo a Agosto (6 cuotas)' },
  { month: 9, name: 'Septiembre', installments: 7, label: 'Marzo a Septiembre (7 cuotas)' },
  { month: 10, name: 'Octubre', installments: 8, label: 'Marzo a Octubre (8 cuotas)' },
  { month: 11, name: 'Noviembre', installments: 9, label: 'Marzo a Noviembre (9 cuotas)' },
  { month: 12, name: 'Diciembre', installments: 10, label: 'Marzo a Diciembre (10 cuotas)' },
];

export function formatBillingMonthsLabel(endMonth: number): string {
  const safe = Number.isInteger(endMonth) && endMonth >= 3 && endMonth <= 12 ? endMonth : 12;
  const found = BILLING_END_MONTH_OPTIONS.find((opt) => opt.month === safe);
  return found ? found.label : 'Marzo a Diciembre (10 cuotas)';
}

const DEFAULT_BILLING_END_MONTH = ACADEMIC_YEAR === 2026 ? 11 : 12;

export const DEFAULT_INSTITUTIONAL_SETTINGS: InstitutionalSettings = {
  id: 'default',
  academic_year: ACADEMIC_YEAR,
  module_hours_default: 12,
  enrollment_fee_clp: 10000,
  monthly_fee_clp: 8000,
  billing_end_month: DEFAULT_BILLING_END_MONTH,
  billing_end_month_by_year: {
    '2026': 11,
  },
  billing_months_label: formatBillingMonthsLabel(DEFAULT_BILLING_END_MONTH),
  bank_name: 'Banco Estado',
  account_type: 'Cuenta Corriente',
  account_holder: 'IGLESIA METODISTA PENTECOSTAL CAMINO AL CIELO',
  account_rut: '65.007.903-5',
  account_number: '62900106128',
  treasury_email: 'seminariobiblicop@gmail.com',
  treasury_whatsapp: '+569 7176 5198',
  maintenance_mode: false,
  maintenance_message:
    'Estamos realizando mejoras en nuestra plataforma para seguir sirviéndote con excelencia académica y espiritual.',
  maintenance_verse:
    '«Todo lo que hagáis, hacedlo de corazón, como para el Señor» — Colosenses 3:23',
  site_cms_config: DEFAULT_SITE_CMS_CONFIG,
};

const STORAGE_KEY = 'sbl_institutional_settings_cache_v1';

function normalizeInstitutionalSettings(raw: Partial<InstitutionalSettings> | null | undefined): InstitutionalSettings {
  const academicYear =
    Number.isInteger(Number(raw?.academic_year)) && Number(raw?.academic_year) >= 2000 && Number(raw?.academic_year) <= 2100
      ? Number(raw?.academic_year)
      : DEFAULT_INSTITUTIONAL_SETTINGS.academic_year;

  const endMonthRaw = Number(raw?.billing_end_month);
  const billingEndMonth =
    Number.isInteger(endMonthRaw) && endMonthRaw >= 3 && endMonthRaw <= 12
      ? endMonthRaw
      : academicYear === 2026
        ? 11
        : 12;

  const byYear: Record<string, number> = { '2026': 11 };
  const rawMap = raw?.billing_end_month_by_year;
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const [k, v] of Object.entries(rawMap)) {
      const y = Number(k);
      const m = Number(v);
      if (Number.isInteger(y) && y >= 2000 && y <= 2100 && Number.isInteger(m) && m >= 3 && m <= 12) {
        byYear[String(y)] = m;
      }
    }
  }
  byYear[String(academicYear)] = billingEndMonth;

  return {
    ...DEFAULT_INSTITUTIONAL_SETTINGS,
    ...raw,
    academic_year: academicYear,
    billing_end_month: billingEndMonth,
    billing_end_month_by_year: byYear,
    billing_months_label:
      typeof raw?.billing_months_label === 'string' && raw.billing_months_label.trim()
        ? raw.billing_months_label.trim()
        : formatBillingMonthsLabel(billingEndMonth),
    site_cms_config: mergeSiteCmsConfig(raw?.site_cms_config),
  };
}

let currentSettings: InstitutionalSettings = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return normalizeInstitutionalSettings(parsed);
        }
      }
    }
  } catch {
    // Ignorar errores de caché local
  }
  return { ...DEFAULT_INSTITUTIONAL_SETTINGS };
})();

let loadedFromServer = false;
let inFlightPromise: Promise<{ settings: InstitutionalSettings; migrationPending: boolean }> | null = null;
let lastMigrationPending = false;
const listeners = new Set<(settings: InstitutionalSettings) => void>();

function notifyListeners(next: InstitutionalSettings) {
  currentSettings = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  listeners.forEach((cb) => cb(next));
}

export function getInstitutionalSettingsSync(): InstitutionalSettings {
  return currentSettings;
}

export function formatClp(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `$${safe.toLocaleString('es-CL')}`;
}

export function buildWhatsappHref(phoneText: string): string {
  const digits = String(phoneText || '').replace(/\D+/g, '');
  return digits.length >= 8 ? `https://wa.me/${digits}` : 'https://wa.me/56971765198';
}

export async function loadInstitutionalSettings(
  force = false
): Promise<{ settings: InstitutionalSettings; migrationPending: boolean }> {
  if (loadedFromServer && !force) {
    return { settings: currentSettings, migrationPending: lastMigrationPending };
  }
  if (inFlightPromise && !force) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const response = await fetch('/api/institutional-settings');
      if (!response.ok) {
        return { settings: currentSettings, migrationPending: lastMigrationPending };
      }
      const data = await response.json().catch(() => ({}));
      if (data?.settings) {
        const merged = normalizeInstitutionalSettings(data.settings);
        lastMigrationPending = Boolean(data.migrationPending);
        loadedFromServer = true;
        notifyListeners(merged);
        return { settings: merged, migrationPending: lastMigrationPending };
      }
      return { settings: currentSettings, migrationPending: lastMigrationPending };
    } catch {
      return { settings: currentSettings, migrationPending: lastMigrationPending };
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}

export async function saveInstitutionalSettings(
  updates: Partial<InstitutionalSettings>
): Promise<{
  ok: boolean;
  settings?: InstitutionalSettings;
  migrationPending?: boolean;
  error?: string;
}> {
  try {
    const response = await authFetch('/api/admin/institutional-settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      return {
        ok: false,
        error: data?.error || 'No se pudieron guardar los parámetros institucionales.',
        migrationPending: Boolean(data?.migrationPending),
      };
    }

    const merged = normalizeInstitutionalSettings(data.settings || updates);
    lastMigrationPending = Boolean(data.migrationPending);
    loadedFromServer = true;
    notifyListeners(merged);
    return {
      ok: true,
      settings: merged,
      migrationPending: lastMigrationPending,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error de conexión al guardar parámetros.',
    };
  }
}

export async function saveMaintenanceSettings(updates: {
  maintenance_mode: boolean;
  maintenance_message?: string;
  maintenance_verse?: string;
}): Promise<{
  ok: boolean;
  settings?: InstitutionalSettings;
  error?: string;
}> {
  try {
    const response = await authFetch('/api/general-admin/maintenance', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      return {
        ok: false,
        error: data?.error || 'No se pudo actualizar el estado de mantención.',
      };
    }

    const merged: InstitutionalSettings = {
      ...DEFAULT_INSTITUTIONAL_SETTINGS,
      ...currentSettings,
      ...(data.settings || updates),
    };
    loadedFromServer = true;
    notifyListeners(merged);
    return {
      ok: true,
      settings: merged,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error de conexión al actualizar mantención.',
    };
  }
}

export function useInstitutionalSettings(): InstitutionalSettings {
  const [settings, setSettings] = useState<InstitutionalSettings>(currentSettings);

  useEffect(() => {
    const listener = (next: InstitutionalSettings) => setSettings(next);
    listeners.add(listener);
    if (!loadedFromServer) {
      loadInstitutionalSettings().catch(() => {});
    }
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return settings;
}

export function useSiteCmsConfig(): SiteCmsConfig {
  const settings = useInstitutionalSettings();
  return settings.site_cms_config || DEFAULT_SITE_CMS_CONFIG;
}

export async function saveCmsConfig(cmsConfig: SiteCmsConfig): Promise<{
  ok: boolean;
  cmsConfig?: SiteCmsConfig;
  persistedInDb?: boolean;
  migrationPending?: boolean;
  error?: string;
}> {
  try {
    const response = await authFetch('/api/admin/cms-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_cms_config: cmsConfig }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      return {
        ok: false,
        error: data?.error || 'No se pudieron guardar los textos y configuraciones de la aplicación.',
      };
    }

    const mergedCms = mergeSiteCmsConfig(data.site_cms_config || cmsConfig);
    const mergedSettings = normalizeInstitutionalSettings({
      ...currentSettings,
      ...(data.settings || {}),
      site_cms_config: mergedCms,
    });
    lastMigrationPending = Boolean(data.migrationPending);
    loadedFromServer = true;
    notifyListeners(mergedSettings);
    return {
      ok: true,
      cmsConfig: mergedCms,
      persistedInDb: Boolean(data.persistedInDb),
      migrationPending: Boolean(data.migrationPending),
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error de conexión al guardar la configuración editorial.',
    };
  }
}

export async function resetCmsConfig(): Promise<{
  ok: boolean;
  cmsConfig?: SiteCmsConfig;
  error?: string;
}> {
  try {
    const response = await authFetch('/api/admin/cms-config/reset', {
      method: 'POST',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      return {
        ok: false,
        error: data?.error || 'No se pudo restaurar la configuración original.',
      };
    }
    const mergedCms = mergeSiteCmsConfig(data.site_cms_config || DEFAULT_SITE_CMS_CONFIG);
    const mergedSettings = normalizeInstitutionalSettings({
      ...currentSettings,
      site_cms_config: mergedCms,
    });
    loadedFromServer = true;
    notifyListeners(mergedSettings);
    return { ok: true, cmsConfig: mergedCms };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error de conexión al restaurar textos originales.',
    };
  }
}

