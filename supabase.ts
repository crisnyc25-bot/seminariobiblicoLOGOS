import { createClient } from '@supabase/supabase-js';

const sanitizeEnvValue = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim().replace(/^['"]|['"]$/g, '').trim();
  return cleaned.length > 0 ? cleaned : undefined;
};

const normalizeSupabaseHttpUrl = (value: unknown): string | undefined => {
  let cleaned = sanitizeEnvValue(value);
  if (!cleaned) return undefined;
  cleaned = cleaned.replace(/^(?:VITE_SUPABASE_URL|SUPABASE_URL)\s*=\s*/i, '').trim();
  cleaned = cleaned.replace(/^['"]|['"]$/g, '').trim();
  if (!cleaned) return undefined;
  if (!/^https?:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
};

const rawViteUrl =
  typeof import.meta !== 'undefined' && (import.meta as any).env
    ? import.meta.env.VITE_SUPABASE_URL
    : undefined;
const rawViteAnon =
  typeof import.meta !== 'undefined' && (import.meta as any).env
    ? import.meta.env.VITE_SUPABASE_ANON_KEY
    : undefined;

const nodeEnv = typeof process !== 'undefined' && process.env ? process.env : {};
const resolvedUrl = normalizeSupabaseHttpUrl(rawViteUrl ?? nodeEnv.VITE_SUPABASE_URL ?? nodeEnv.SUPABASE_URL);
const resolvedAnonKey = sanitizeEnvValue(rawViteAnon ?? nodeEnv.VITE_SUPABASE_ANON_KEY)?.replace(
  /^VITE_SUPABASE_ANON_KEY\s*=\s*/i,
  ''
);

export const isSupabaseConfigured = Boolean(resolvedUrl && resolvedAnonKey);
const isHeadlessNode = typeof window === 'undefined';
if (!isSupabaseConfigured && !isHeadlessNode) {
  console.warn(
    'Falta una URL o clave válida de Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Revisa las variables en Vercel y haz Redeploy.'
  );
}

const supabaseUrl = resolvedUrl || 'https://placeholder.supabase.co';
const supabaseAnonKey = resolvedAnonKey || 'placeholder-anon-key';

const isNetworkFetchError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as any).message || '').toLowerCase();
  return (
    err instanceof TypeError ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed')
  );
};

const resilientSupabaseFetch: typeof fetch = async (input, init) => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new Response(
      JSON.stringify({
        error: 'network_unavailable',
        error_description: 'Sin conexión a internet disponible.',
        message: 'Sin conexión a internet disponible.',
      }),
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fetch(input, init);
    } catch (err) {
      lastError = err;
      if (init?.signal?.aborted || !isNetworkFetchError(err) || attempt === maxAttempts - 1) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }

  if (isNetworkFetchError(lastError)) {
    return new Response(
      JSON.stringify({
        error: 'network_unavailable',
        error_description: 'No fue posible conectar con el servidor de autenticación.',
        message: 'No fue posible conectar con el servidor.',
      }),
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  throw lastError;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: resilientSupabaseFetch,
  },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const clearSupabaseSession = async () => {
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Ignorar errores al cerrar localmente
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('sb-') || key.includes('supabase.auth.token') || key.includes('supabase'))) {
          localStorage.removeItem(key);
        }
      }
    }
  } catch {
    // Ignorar errores de acceso a localStorage
  }
};

