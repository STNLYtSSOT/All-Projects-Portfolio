/**
 * The email every administrator gets when someone's account is added or changed. An administrator
 * can do everything here, so if one of their accounts is ever misused to add a new one or to let
 * a stranger in, the others hear of it the same minute instead of finding it in the audit log.
 */
import type { Ctx } from '../http/route.ts';
import type { UserRow } from '../http/session.ts';
import { adminEmails, letter, whenText } from './admin-mail.ts';
import { loadSettings } from './settings-store.ts';

/** `did` finishes the sentence "Nana Yeboah (nana) ...". `alsoTo`: an address that has just been replaced. */
interface AccountChange {
  person: Pick<UserRow, 'name' | 'username'>;
  did: string;
  alsoTo?: string | null;
}

async function sendAccountAlert(ctx: Ctx, { person, did, alsoTo }: AccountChange) {
  const to = await adminEmails(ctx.db);
  if (alsoTo && !to.includes(alsoTo)) to.push(alsoTo);
  if (!to.length) return;
  const by = ctx.auth!.user;
  await ctx.mail(
    letter({
      clinic: (await loadSettings(ctx.db)).clinicName,
      to,
      subject: `the account of ${person.name} was changed`,
      heading: 'An account was changed',
      first: `${by.name} (${by.username}) ${did}, on ${whenText(ctx.now)}.`,
      details: [ctx.device ? `Device: ${ctx.device}` : '', ctx.ip ? `Internet address: ${ctx.ip}` : ''].filter(Boolean),
      next: [
        'If you expected this: nothing to do.',
        `If nobody planned this: ask ${by.name} at once. If it was not them, remove the access of ${by.username} under Users & settings, and look at the audit log for what else was changed.`,
      ],
    }),
  );
}

/** In the background: the change is already saved, and must not fail or wait because of an email. */
export function alertAccount(ctx: Ctx, change: AccountChange): void {
  sendAccountAlert(ctx, change).catch((err: unknown) => ctx.req.log.error({ err }, 'Account change email failed'));
}
