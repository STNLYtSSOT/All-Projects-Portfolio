import { z } from 'zod';
import { CategoryKind, LocationType } from '../enums.ts';
import { Id, IsoDate, OptionalText, Phone, RequiredText, Timestamps } from '../primitives.ts';

export const Location = z.object({
  id: Id,
  name: RequiredText(80),
  type: LocationType,
  isActive: z.boolean(),
  ...Timestamps,
});
export type Location = z.infer<typeof Location>;

export const CreateLocationRequest = Location.pick({ name: true, type: true });
export type CreateLocationRequest = z.infer<typeof CreateLocationRequest>;
export const UpdateLocationRequest = Location.pick({ name: true, type: true, isActive: true }).partial();
export type UpdateLocationRequest = z.infer<typeof UpdateLocationRequest>;

export const Category = z.object({
  id: Id,
  name: RequiredText(80),
  kind: CategoryKind,
  isActive: z.boolean(),
  ...Timestamps,
});
export type Category = z.infer<typeof Category>;

export const CreateCategoryRequest = Category.pick({ name: true, kind: true });
export type CreateCategoryRequest = z.infer<typeof CreateCategoryRequest>;
export const UpdateCategoryRequest = Category.pick({ name: true, kind: true, isActive: true }).partial();
export type UpdateCategoryRequest = z.infer<typeof UpdateCategoryRequest>;

export const Bank = z.object({
  id: Id,
  name: RequiredText(80),
  isActive: z.boolean(),
  ...Timestamps,
});
export type Bank = z.infer<typeof Bank>;

export const CreateBankRequest = Bank.pick({ name: true });
export type CreateBankRequest = z.infer<typeof CreateBankRequest>;
export const UpdateBankRequest = Bank.pick({ name: true, isActive: true }).partial();
export type UpdateBankRequest = z.infer<typeof UpdateBankRequest>;

/** Clinic-wide settings, stored as key/value rows but sent as one typed object. */
export const Settings = z.object({
  clinicName: RequiredText(120),
  clinicAddress: OptionalText(300),
  clinicPhone: Phone.nullable().optional(),
  clinicEmail: z.email().nullable().optional(),
  logoUrl: z.url().nullable().optional(),
  /** Batches expiring within these many days are flagged, smallest first. */
  expiryWarningDays: z.array(z.number().int().min(1).max(365)).min(1).max(3),
  lowStockEmailEnabled: z.boolean(),
  alertEmails: z.array(z.email()).max(10),
  sessionIdleMinutes: z.number().int().min(5).max(240),
  defaultLocationId: Id,
  /** When the clinic's web address runs out, as Namecheap shows it. Drives the renewal reminder. */
  webAddressExpiresOn: IsoDate,
});
export type Settings = z.infer<typeof Settings>;

export const UpdateSettingsRequest = Settings.partial();
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequest>;
