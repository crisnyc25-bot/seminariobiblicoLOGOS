export type VisualIdentity = 'tech' | 'editorial';

export interface VisualIdentityMeta {
  id: VisualIdentity;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
}

export const VISUAL_IDENTITY_STORAGE_KEY = 'sbl_visual_identity';
export const VISUAL_IDENTITY_USER_PREFIX = 'sbl_visual_identity_user_';
export const VISUAL_IDENTITY_CHANGE_EVENT = 'sbl:visual-identity-change';

export const VISUAL_IDENTITY_OPTIONS: VisualIdentityMeta[] = [
  {
    id: 'tech',
    label: 'Tecnológico',
    shortLabel: 'Tecnológico',
    tagline: 'Aurora & Cristal Digital',
    description: 'Identidad digital luminosa con transparencias, degradados y modos Claro, Atardecer y Oscuro.',
  },
  {
    id: 'editorial',
    label: 'Editorial',
    shortLabel: 'Editorial',
    tagline: 'Papel, Tinta y Profundidad',
    description: 'Diseño editorial académico inspirado en revistas culturales, catálogos universitarios y libros impresos.',
  },
];

export function isValidVisualIdentity(value: unknown): value is VisualIdentity {
  return value === 'tech' || value === 'editorial';
}

export function readStoredVisualIdentity(userId?: string | null): VisualIdentity {
  if (typeof window === 'undefined') return 'tech';
  try {
    if (userId) {
      const perUser = localStorage.getItem(`${VISUAL_IDENTITY_USER_PREFIX}${userId}`);
      if (isValidVisualIdentity(perUser)) return perUser;
    }
    const saved = localStorage.getItem(VISUAL_IDENTITY_STORAGE_KEY);
    if (isValidVisualIdentity(saved)) return saved;
  } catch {
    // Ignorar errores de almacenamiento local
  }
  return 'tech';
}

export function persistVisualIdentity(mode: VisualIdentity, userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(VISUAL_IDENTITY_STORAGE_KEY, mode);
    if (userId) {
      localStorage.setItem(`${VISUAL_IDENTITY_USER_PREFIX}${userId}`, mode);
    }
  } catch {
    // Ignorar errores de almacenamiento local
  }
}

export function getVisualIdentityMeta(mode: VisualIdentity): VisualIdentityMeta {
  return VISUAL_IDENTITY_OPTIONS.find((opt) => opt.id === mode) || VISUAL_IDENTITY_OPTIONS[0];
}
