export type CookieDecision = 'accepted' | 'essential_only';

export interface CookieConsentState {
  decision: CookieDecision;
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string;
  version: string;
}

const CONSENT_STORAGE_KEY = 'sbl_cookie_consent_v1';
const CONSENT_VERSION = '2026-11-30';

type ConsentListener = (consent: CookieConsentState | null) => void;
const listeners = new Set<ConsentListener>();

export function getCookieConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      (parsed.decision === 'accepted' || parsed.decision === 'essential_only')
    ) {
      return {
        decision: parsed.decision,
        necessary: true,
        preferences: Boolean(parsed.preferences),
        analytics: Boolean(parsed.analytics),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        version: typeof parsed.version === 'string' ? parsed.version : CONSENT_VERSION,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCookieConsent(decision: CookieDecision): CookieConsentState {
  const next: CookieConsentState = {
    decision,
    necessary: true,
    preferences: decision === 'accepted',
    analytics: decision === 'accepted',
    updatedAt: new Date().toISOString(),
    version: CONSENT_VERSION,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignorar errores de almacenamiento privado
    }
  }
  listeners.forEach((cb) => cb(next));
  return next;
}

export function clearCookieConsent(): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(CONSENT_STORAGE_KEY);
    } catch {
      // Ignorar
    }
  }
  listeners.forEach((cb) => cb(null));
}

export function hasAnalyticsConsent(): boolean {
  const current = getCookieConsent();
  return current?.decision === 'accepted' && current.analytics === true;
}

export function subscribeCookieConsent(listener: ConsentListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
