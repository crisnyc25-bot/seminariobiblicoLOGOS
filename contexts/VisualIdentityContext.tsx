import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  VisualIdentity,
  VISUAL_IDENTITY_CHANGE_EVENT,
  isValidVisualIdentity,
  persistVisualIdentity,
  readStoredVisualIdentity,
} from '../services/visualIdentityService';
import { applyThemeToDocument, readStoredTheme } from '../services/themeService';
import { supabase } from '../supabase';

interface VisualIdentityContextValue {
  visualIdentity: VisualIdentity;
  isEditorial: boolean;
  setVisualIdentity: (mode: VisualIdentity, options?: { syncAccount?: boolean }) => void;
  toggleVisualIdentity: () => void;
  syncFromAuthenticatedUser: (userId?: string | null, metadataIdentity?: unknown) => void;
}

const VisualIdentityContext = createContext<VisualIdentityContextValue | undefined>(undefined);

function applyVisualIdentityToDocument(mode: VisualIdentity): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-sbl-identity', mode);

  if (mode === 'editorial') {
    root.classList.add('sbl-editorial');
    root.classList.remove('dark', 'sunset');
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', '#F5F1E8');
    }
  } else {
    root.classList.remove('sbl-editorial');
    // Restaurar inmediatamente el modo de color Tecnológico guardado sin perder la preferencia del usuario
    applyThemeToDocument(readStoredTheme());
  }
}

export const VisualIdentityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [visualIdentity, setVisualIdentityState] = useState<VisualIdentity>(() => readStoredVisualIdentity());
  const [activeUserId, setActiveUserId] = useState<string | null>(null);

  useEffect(() => {
    applyVisualIdentityToDocument(visualIdentity);
    persistVisualIdentity(visualIdentity, activeUserId);
  }, [visualIdentity, activeUserId]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'sbl_visual_identity' && isValidVisualIdentity(e.newValue)) {
        setVisualIdentityState(e.newValue);
      }
    };
    const handleCustom = (e: Event) => {
      const detail = (e as CustomEvent<VisualIdentity>).detail;
      if (isValidVisualIdentity(detail)) {
        setVisualIdentityState(detail);
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(VISUAL_IDENTITY_CHANGE_EVENT, handleCustom);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(VISUAL_IDENTITY_CHANGE_EVENT, handleCustom);
    };
  }, []);

  const setVisualIdentity = useCallback(
    (mode: VisualIdentity, options?: { syncAccount?: boolean }) => {
      setVisualIdentityState(mode);
      persistVisualIdentity(mode, activeUserId);
      applyVisualIdentityToDocument(mode);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(VISUAL_IDENTITY_CHANGE_EVENT, { detail: mode }));
      }

      if (options?.syncAccount !== false && activeUserId) {
        supabase.auth
          .updateUser({
            data: {
              sbl_visual_identity: mode,
            },
          })
          .catch(() => {
            // Persistencia remota opcional en metadata de auth; la preferencia local ya quedó guardada.
          });
      }
    },
    [activeUserId]
  );

  const toggleVisualIdentity = useCallback(() => {
    setVisualIdentity(visualIdentity === 'editorial' ? 'tech' : 'editorial');
  }, [visualIdentity, setVisualIdentity]);

  const syncFromAuthenticatedUser = useCallback((userId?: string | null, metadataIdentity?: unknown) => {
    if (!userId) {
      setActiveUserId(null);
      return;
    }
    setActiveUserId(userId);
    if (isValidVisualIdentity(metadataIdentity)) {
      setVisualIdentityState(metadataIdentity);
      persistVisualIdentity(metadataIdentity, userId);
      applyVisualIdentityToDocument(metadataIdentity);
      return;
    }
    const perUserStored = readStoredVisualIdentity(userId);
    setVisualIdentityState(perUserStored);
    persistVisualIdentity(perUserStored, userId);
    applyVisualIdentityToDocument(perUserStored);
  }, []);

  return (
    <VisualIdentityContext.Provider
      value={{
        visualIdentity,
        isEditorial: visualIdentity === 'editorial',
        setVisualIdentity,
        toggleVisualIdentity,
        syncFromAuthenticatedUser,
      }}
    >
      {children}
    </VisualIdentityContext.Provider>
  );
};

export function useVisualIdentity(): VisualIdentityContextValue {
  const ctx = useContext(VisualIdentityContext);
  if (!ctx) {
    throw new Error('useVisualIdentity must be used within VisualIdentityProvider');
  }
  return ctx;
}
