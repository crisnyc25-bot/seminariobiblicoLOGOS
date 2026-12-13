import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';

export type FontScale = 'xsmall' | 'small' | 'normal' | 'large' | 'xlarge';

export interface AccessibilityPreferences {
  fontScale: FontScale;
  readingComfort: boolean;
  highContrast: boolean;
  wideSpacing: boolean;
  reduceMotion: boolean;
}

const DEFAULT_PREFERENCES: AccessibilityPreferences = {
  fontScale: 'normal',
  readingComfort: false,
  highContrast: false,
  wideSpacing: false,
  reduceMotion: false,
};

const VALID_SCALES = new Set<FontScale>(['xsmall', 'small', 'normal', 'large', 'xlarge']);
const STORAGE_KEY = 'sbl_a11y_prefs_v1';

interface AccessibilityContextValue {
  prefs: AccessibilityPreferences;
  setFontScale: (scale: FontScale) => void;
  togglePref: (key: keyof Omit<AccessibilityPreferences, 'fontScale'>) => void;
  resetPrefs: () => void;
  hasActiveCustomizations: boolean;
}

const AccessibilityContext = createContext<AccessibilityContextValue>({
  prefs: DEFAULT_PREFERENCES,
  setFontScale: () => {},
  togglePref: () => {},
  resetPrefs: () => {},
  hasActiveCustomizations: false,
});

function loadStoredPrefs(): AccessibilityPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw);
    const scale = parsed?.fontScale as FontScale;
    return {
      fontScale: VALID_SCALES.has(scale) ? scale : 'normal',
      readingComfort: Boolean(parsed?.readingComfort),
      highContrast: Boolean(parsed?.highContrast),
      wideSpacing: Boolean(parsed?.wideSpacing),
      reduceMotion: Boolean(parsed?.reduceMotion),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export const AccessibilityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<AccessibilityPreferences>(loadStoredPrefs);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('sbl-font-xsmall', 'sbl-font-small', 'sbl-font-large', 'sbl-font-xlarge');
    if (prefs.fontScale !== 'normal') {
      root.classList.add(`sbl-font-${prefs.fontScale}`);
    }

    root.classList.toggle('sbl-reading-comfort', prefs.readingComfort);
    root.classList.toggle('sbl-high-contrast', prefs.highContrast);
    root.classList.toggle('sbl-wide-spacing', prefs.wideSpacing);
    root.classList.toggle('sbl-reduce-motion', prefs.reduceMotion);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [prefs]);

  const setFontScale = useCallback((fontScale: FontScale) => {
    setPrefs((prev) => ({ ...prev, fontScale }));
  }, []);

  const togglePref = useCallback((key: keyof Omit<AccessibilityPreferences, 'fontScale'>) => {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFERENCES);
  }, []);

  const hasActiveCustomizations = useMemo(
    () =>
      prefs.fontScale !== 'normal' ||
      prefs.readingComfort ||
      prefs.highContrast ||
      prefs.wideSpacing ||
      prefs.reduceMotion,
    [prefs]
  );

  const value = useMemo(
    () => ({ prefs, setFontScale, togglePref, resetPrefs, hasActiveCustomizations }),
    [prefs, setFontScale, togglePref, resetPrefs, hasActiveCustomizations]
  );

  return <AccessibilityContext.Provider value={value}>{children}</AccessibilityContext.Provider>;
};

export function useAccessibility() {
  return useContext(AccessibilityContext);
}
