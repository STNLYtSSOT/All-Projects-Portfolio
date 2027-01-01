import { createClient } from '@supabase/supabase-js';
import { clearSavedSignIn, dropExpiredSignIn } from './lib/idleSession';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase configuration environment keys.');
}

// The library's own default name, spelled out so the saved sign-in can be removed.
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

// Must stay above createClient, which restores and renews a saved sign-in.
dropExpiredSignIn(storageKey);

export const supabase = createClient(supabaseUrl, supabaseAnonKey, { auth: { storageKey } });

function savedAccessToken(): string | null {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? 'null')?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * Signs out on this device only. supabase.auth.signOut() keeps the sign-in when
 * the server can't be reached, so the saved copy is removed first.
 */
export async function signOutThisDevice(): Promise<void> {
  const accessToken = savedAccessToken();
  clearSavedSignIn(storageKey);
  await supabase.auth.signOut({ scope: 'local' });
  if (!accessToken) return;
  // Best effort: the server also ends sign-ins that stay unused.
  const { error } = await supabase.auth.admin.signOut(accessToken, 'local');
  if (error) console.error('Server sign-out failed (signed out on this device):', error);
}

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
