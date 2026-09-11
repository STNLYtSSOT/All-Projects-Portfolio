/**
 * Decodes the custom claims baked into a session's access token by the
 * Custom Access Token Hook (see admin_two_step_verification.sql). This is
 * necessary because supabase-js's session/user objects don't surface
 * custom JWT claims — they have to be read directly off the raw token.
 */
export function getSessionClaims(session) {
  if (!session?.access_token) return {};
  try {
    const payload = session.access_token.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded));
  } catch {
    return {};
  }
}
