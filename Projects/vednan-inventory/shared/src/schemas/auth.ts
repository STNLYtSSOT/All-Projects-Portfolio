import { z } from 'zod';
import { PASSWORD_ROLES, Role } from '../enums.ts';
import { Id, IsoDateTime, ListQuery, OptionalText, RequiredText, Timestamps } from '../primitives.ts';

export const Pin = z.string().regex(/^\d{6}$/, 'PIN must be 6 digits');
export const Password = z.string().min(12, 'At least 12 characters').max(128);
export const TotpCode = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your app');
export const RecoveryCode = z.string().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/i, 'Recovery codes look like ABCD-1234');
export const Username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, '3–32 letters, numbers, dots, dashes or underscores');

/** A signed-in user as the API returns it. Hashes and secrets are never sent. */
export const User = z.object({
  id: Id,
  name: RequiredText(100),
  username: Username,
  /** What the dashboard greets them with, chosen by them. Null means their first name. */
  greetingName: z.string().nullable(),
  email: z.email().nullable(),
  role: Role,
  isActive: z.boolean(),
  mfaEnabled: z.boolean(),
  mustChangeSecret: z.boolean(),
  lastLoginAt: IsoDateTime.nullable(),
  lockedUntil: IsoDateTime.nullable(),
  ...Timestamps,
});
export type User = z.infer<typeof User>;

/** The one-time token of the bot check on the sign-in page. Needed when the server has the check switched on. */
const botToken = z.string().max(2048).optional();

export const LoginRequest = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('password'),
    username: Username,
    password: z.string().min(1).max(128),
    /** Required for Admin and Manager; the API answers MFA_REQUIRED without it. */
    totp: TotpCode.optional(),
    recoveryCode: RecoveryCode.optional(),
    botToken,
  }),
  z.object({
    method: z.literal('pin'),
    username: Username,
    pin: Pin,
    botToken,
  }),
]);
export type LoginRequest = z.infer<typeof LoginRequest>;

export const Session = z.object({
  user: User,
  idleExpiresAt: IsoDateTime,
  /** Minutes without use after which the server ends the session, and the screen signs itself out. */
  idleMinutes: z.number().int().positive(),
  /** True when the browser is an approved device (PIN sign-in allowed). */
  deviceApproved: z.boolean(),
  /**
   * Steps the user must finish before anything else works: change the one-time
   * PIN or password, then (Admin and Manager) set up the authenticator app.
   */
  setupNeeded: z.array(z.enum(['change_secret', 'mfa'])).default([]),
});
export type Session = z.infer<typeof Session>;

/** Start authenticator setup: the secret to scan (shown once, as a QR code). */
export const MfaSetupResponse = z.object({
  secret: z.string(),
  otpauthUrl: z.string(),
});
export type MfaSetupResponse = z.infer<typeof MfaSetupResponse>;

export const MfaConfirmRequest = z.object({ code: TotpCode });
export type MfaConfirmRequest = z.infer<typeof MfaConfirmRequest>;

/** Ten one-time recovery codes, shown once, for when the phone is lost. */
export const MfaConfirmResponse = z.object({ recoveryCodes: z.array(z.string()).length(10) });
export type MfaConfirmResponse = z.infer<typeof MfaConfirmResponse>;

export const ChangePinRequest = z
  .object({ currentPin: Pin, newPin: Pin })
  .refine((v) => v.currentPin !== v.newPin, { path: ['newPin'], message: 'Choose a different PIN' })
  .refine((v) => !/^(\d)\1{5}$/.test(v.newPin) && !['123456', '654321'].includes(v.newPin), {
    path: ['newPin'],
    message: 'This PIN is too easy to guess',
  });
export type ChangePinRequest = z.infer<typeof ChangePinRequest>;

export const ChangePasswordRequest = z.object({ currentPassword: z.string().min(1).max(128), newPassword: Password });
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequest>;

/* ---------- Users (admin) ---------- */

export const UserListQuery = ListQuery.extend({
  role: Role.optional(),
  active: z.enum(['true', 'false']).optional(),
});
export type UserListQuery = z.infer<typeof UserListQuery>;

/** A blank email box means no email. */
const OptionalEmail = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.email().nullable());

/** The username is the first thing anyone would try. */
export const holdsUsername = (password: string, username: string) => password.toLowerCase().includes(username.toLowerCase());

export const CreateUserRequest = z
  .object({
    name: RequiredText(100),
    username: Username,
    email: OptionalEmail.optional(),
    role: Role,
    /** Their first password (Admin and Manager), typed by the administrator adding them. PIN roles get a one-time PIN instead. */
    password: Password.optional(),
  })
  .refine((v) => !PASSWORD_ROLES.includes(v.role) || !!v.password, { path: ['password'], message: 'Type a first password for them' })
  .refine((v) => !v.password || !holdsUsername(v.password, v.username), { path: ['password'], message: 'Do not use their username in the password' })
  .refine((v) => !PASSWORD_ROLES.includes(v.role) || !!v.email, {
    path: ['email'],
    message: 'Admins and managers need an email for sign-in alerts and 2FA setup',
  });
export type CreateUserRequest = z.infer<typeof CreateUserRequest>;

/** The first PIN or password must be changed at first sign-in. A PIN is made up by the server and shown once. */
export const CreateUserResponse = z.object({
  user: User,
  temporaryPin: z.string().regex(/^\d{6}$/).nullable(),
});
export type CreateUserResponse = z.infer<typeof CreateUserResponse>;

export const UpdateUserRequest = z
  .object({
    name: RequiredText(100),
    /** Used in the dashboard greeting and nowhere else. Blank goes back to their first name. */
    greetingName: z
      .string()
      .trim()
      .max(20, 'At most 20 characters')
      .transform((v) => v || null)
      .nullable(),
    email: OptionalEmail,
    role: Role,
  })
  .partial();
export type UpdateUserRequest = z.infer<typeof UpdateUserRequest>;

export const ResetSecretRequest = z.object({
  /** The new password (Admin and Manager). They must replace it when they next sign in. */
  password: Password.optional(),
  /** Their phone is lost or new, so the authenticator app is set up again too. */
  newPhone: z.boolean().optional(),
});
export type ResetSecretRequest = z.infer<typeof ResetSecretRequest>;

export const ResetSecretResponse = CreateUserResponse.omit({ user: true });
export type ResetSecretResponse = z.infer<typeof ResetSecretResponse>;

/* ---------- Approved devices (for PIN sign-in) ---------- */

export const Device = z.object({
  id: Id,
  userId: Id,
  userName: z.string(),
  name: RequiredText(100),
  approved: z.boolean(),
  approvedBy: Id.nullable(),
  lastSeenAt: IsoDateTime.nullable(),
  revokedAt: IsoDateTime.nullable(),
  note: OptionalText(),
  createdAt: IsoDateTime,
});
export type Device = z.infer<typeof Device>;
