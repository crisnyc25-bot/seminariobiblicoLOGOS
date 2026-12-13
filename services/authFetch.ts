import { supabase } from '../supabase';

/**
 * Envuelve fetch() adjuntando automáticamente el token JWT de Supabase
 * en la cabecera Authorization: Bearer para autenticar rutas del servidor (/api/*).
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  try {
    const { data } = await supabase.auth.getSession();
    const accessToken = data?.session?.access_token;
    if (accessToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }
  } catch {
    // Si no hay sesión disponible, la petición continúa y el backend responderá 401 si es protegida
  }

  return fetch(input, {
    ...init,
    headers
  });
}

export async function getAuthAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token ?? null;
  } catch {
    return null;
  }
}
