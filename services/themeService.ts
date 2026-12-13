export type ThemeMode = 'light' | 'sunset' | 'dark';

export interface ThemeMeta {
  id: ThemeMode;
  label: string;
  shortLabel: string;
  subtitle: string;
  metaThemeColor: string;
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: 'light',
    label: 'Claro · Día',
    shortLabel: 'Claro',
    subtitle: 'Día luminoso Aurora Perla',
    metaThemeColor: '#eaf2f8',
  },
  {
    id: 'sunset',
    label: 'Atardecer',
    shortLabel: 'Atardecer',
    subtitle: 'Crepúsculo cálido ámbar y ciruela',
    metaThemeColor: '#241022',
  },
  {
    id: 'dark',
    label: 'Oscuro · Noche',
    shortLabel: 'Oscuro',
    subtitle: 'Noche profunda Aurora Nocturno',
    metaThemeColor: '#0a3352',
  },
];

export function isValidThemeMode(value: string | null | undefined): value is ThemeMode {
  return value === 'light' || value === 'sunset' || value === 'dark';
}

export function readStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem('theme');
    if (isValidThemeMode(saved)) return saved;
  } catch {
    // Ignorar errores de almacenamiento local
  }
  return 'dark';
}

export function getThemeMeta(mode: ThemeMode): ThemeMeta {
  return THEME_OPTIONS.find((opt) => opt.id === mode) || THEME_OPTIONS[2];
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isEditorialActive =
    root.classList.contains('sbl-editorial') || root.getAttribute('data-sbl-identity') === 'editorial';

  try {
    localStorage.setItem('theme', mode);
  } catch {
    // Ignorar errores de almacenamiento local
  }

  if (isEditorialActive) {
    root.classList.remove('dark', 'sunset');
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', '#F5F1E8');
    }
    return;
  }

  if (mode === 'light') {
    root.classList.remove('dark', 'sunset');
  } else if (mode === 'sunset') {
    root.classList.add('dark', 'sunset');
  } else {
    root.classList.add('dark');
    root.classList.remove('sunset');
  }

  const meta = getThemeMeta(mode);
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', meta.metaThemeColor);
  }
}
