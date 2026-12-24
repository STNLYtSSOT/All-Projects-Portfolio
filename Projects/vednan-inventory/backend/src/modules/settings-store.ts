/**
 * Clinic settings live as key/value rows (one per field) so a new setting never
 * needs a migration. Read often (every request checks the idle timeout), so they
 * are cached for a few seconds and the cache is dropped on every change.
 */
import { Settings, WEB_ADDRESS_FIRST_EXPIRY, type UpdateSettingsRequest } from '@vednan/shared';
import { asc, eq } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';

export const DEFAULT_SETTINGS: Omit<Settings, 'defaultLocationId'> = {
  clinicName: 'Vednan Medical Centre',
  clinicAddress: null,
  clinicPhone: null,
  clinicEmail: null,
  logoUrl: null,
  expiryWarningDays: [30, 60, 90],
  lowStockEmailEnabled: false,
  alertEmails: [],
  sessionIdleMinutes: 30,
  webAddressExpiresOn: WEB_ADDRESS_FIRST_EXPIRY,
};

const TTL_MS = 5_000;
const cache = new WeakMap<Db, { at: number; value: Settings }>();

export async function loadSettings(db: Db): Promise<Settings> {
  const hit = cache.get(db);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const rows = await db.select().from(s.settings);
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  let defaultLocationId = stored.defaultLocationId as string | undefined;
  if (!defaultLocationId) {
    const [first] = await db.select({ id: s.locations.id }).from(s.locations).orderBy(asc(s.locations.createdAt)).limit(1);
    defaultLocationId = first?.id;
  }
  // Unknown or broken keys fall back to defaults instead of breaking sign-in.
  const merged = { ...DEFAULT_SETTINGS, ...stored, defaultLocationId };
  const parsed = Settings.safeParse(merged);
  const value = parsed.success ? parsed.data : ({ ...DEFAULT_SETTINGS, defaultLocationId } as Settings);
  cache.set(db, { at: Date.now(), value });
  return value;
}

export async function saveSettings(db: Db, patch: UpdateSettingsRequest, userId: string) {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  // All or nothing, so a form that fails half way leaves the settings as they were.
  await db.transaction(async (tx) => {
    for (const [key, value] of entries)
      // An emptied box goes back to its default, which is empty.
      if (value === null) await tx.delete(s.settings).where(eq(s.settings.key, key));
      else
        await tx
          .insert(s.settings)
          .values({ key, value, updatedBy: userId })
          .onConflictDoUpdate({ target: s.settings.key, set: { value, updatedBy: userId, updatedAt: new Date().toISOString() } });
  });
  cache.delete(db);
  return loadSettings(db);
}
