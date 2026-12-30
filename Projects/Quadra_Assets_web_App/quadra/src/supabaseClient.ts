import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase configuration environment keys.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * Checks a password without touching the current sign-in. Signing in again on
 * the main client would replace a two-factor session with a password-only one.
 */
export async function isCorrectPassword(email: string, password: string, captchaToken?: string): Promise<boolean> {
  const checker = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'quadra-password-check' },
  });
  const { error } = await checker.auth.signInWithPassword({ email, password, options: { captchaToken } });
  if (error) {
    if (error.code === 'invalid_credentials') return false;
    throw error;
  }
  await checker.auth.signOut({ scope: 'local' });
  return true;
}
