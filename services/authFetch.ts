import { supabase } from '../supabase';

/**
 * Envuelve fetch() adjuntando automáticamente el token JWT de Supabase
 * en la cabecera Authorization: Bearer para autenticar rutas del servidor (/api/*).
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const buildHeaders = (token?: string | null) => {
    const headers = new Headers(init.headers);
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  let accessToken: string | null = null;
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    const expiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0;
    if (session && expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      accessToken = refreshed?.session?.access_token ?? session.access_token ?? null;
    } else {
      accessToken = session?.access_token ?? null;
    }
  } catch {
    // Si no hay sesión disponible, la petición continúa y el backend responderá 401 si es protegida
  }

  const response = await fetch(input, {
    ...init,
    headers: buildHeaders(accessToken),
  });

  if (response.status === 401 && !(init.headers && new Headers(init.headers).has('Authorization'))) {
    try {
      const { data: refreshed } = await supabase.auth.refreshSession();
      const freshToken = refreshed?.session?.access_token;
      if (freshToken && freshToken !== accessToken) {
        return fetch(input, {
          ...init,
          headers: buildHeaders(freshToken),
        });
      }
    } catch {
      // Mantener la respuesta 401 original si no se pudo refrescar
    }
  }

  return response;
}

export async function getAuthAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token ?? null;
  } catch {
    return null;
  }
}
