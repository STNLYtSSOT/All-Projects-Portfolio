export const MIN_PASSWORD_LENGTH = 10;

const LEAK_CHECK_TIMEOUT_MS = 4000;

/**
 * Looks the password up in Have I Been Pwned's list of leaked passwords.
 * Only the first 5 characters of its SHA-1 hash leave the browser, so the
 * service never learns the password. If the service can't be reached the
 * answer is "not leaked", because an outage must not block sign-up.
 */
async function isLeaked(password: string): Promise<boolean> {
  try {
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      signal: AbortSignal.timeout(LEAK_CHECK_TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const suffix = hash.slice(5);
    return (await response.text()).split('\n').some((line) => line.split(':')[0] === suffix);
  } catch (err) {
    console.error('Leaked-password check failed (non-fatal):', err);
    return false;
  }
}

/** Returns what is wrong with a new password, or null when it can be used. */
export async function findPasswordProblem(password: string): Promise<string | null> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (await isLeaked(password)) {
    return 'This password has appeared in a data leak, so attackers will try it. Choose a different one.';
  }
  return null;
}
