import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

// Use a placeholder URL/key when env vars are unset so createClient does not throw on startup
const resolvedUrl = supabaseUrl || 'https://placeholder.supabase.co';
const resolvedKey = supabaseKey || 'placeholder-anon-key';

if (!supabaseUrl || !supabaseKey) {
  console.warn('[supabase] VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is not configured.');
}

export const supabase = createClient(resolvedUrl, resolvedKey, {
  auth: {
    // PKCE needs the verifier across redirects, but tokens stay in memory.
    storage: (() => {
      const values = new Map<string,string>();
      return {
        getItem: (key:string) => key.endsWith('-code-verifier') ? sessionStorage.getItem(key) : values.get(key) ?? null,
        setItem: (key:string, value:string) => {
          if (key.endsWith('-code-verifier')) sessionStorage.setItem(key,value);
          else values.set(key,value);
        },
        removeItem: (key:string) => { sessionStorage.removeItem(key); values.delete(key); }
      };
    })(),
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});

