/**
 * Low-stock and expiry alerts, and the daily email that sends them.
 *
 * The email goes once a day to the addresses in Settings, only when
 * "Email low-stock alerts" is on and there is something to report. Mail is sent
 * through Resend's HTTP API when RESEND_API_KEY is set (free for 100 a day);
 * without it the email is written to the server log instead, so nothing breaks
 * in development.
 */
import { daysUntil, expiryStatus, multiplyMoney, suggestedOrderQty, type ExpiryAlert, type LowStockAlert, type PlaceStockAlert } from '@vednan/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { Config } from '../config.ts';
import { schema as s, type Db } from '../db/client.ts';
import type { Handlers } from '../http/route.ts';
import { todayOf } from '../lib/paging.ts';
import { productViews } from './catalogue.ts';
import { placeAlerts } from './places.ts';
import { loadSettings } from './settings-store.ts';

export async function lowStock(db: Db, today: string): Promise<LowStockAlert[]> {
  const products = (await productViews(db, today, eq(s.products.isActive, true))).filter((p) => p.stockStatus !== 'ok');
  if (!products.length) return [];
  // The supplier of each product's most recent invoice line, for "order from".
  type Row = { product_id: string; supplier_id: string | null; supplier_name: string | null };
  const result = await db.execute(sql`
    SELECT DISTINCT ON (l.product_id) l.product_id, i.supplier_id, sup.name AS supplier_name
    FROM invoice_lines l
    JOIN invoices i ON i.id = l.invoice_id AND i.status <> 'voided'
    LEFT JOIN suppliers sup ON sup.id = i.supplier_id
    WHERE l.product_id IS NOT NULL
    ORDER BY l.product_id, i.invoice_date DESC, i.created_at DESC`);
  // Both drivers (pg and PGlite) return { rows }.
  const bySupplier = new Map((result as unknown as { rows: Row[] }).rows.map((r) => [r.product_id, r]));
  return products
    .map((p) => {
      const sup = bySupplier.get(p.id);
      return {
        productId: p.id,
        productName: [p.name, p.strength].filter(Boolean).join(' '),
        categoryName: p.categoryName,
        unit: p.unit,
        onHand: p.onHand,
        reorderLevel: p.reorderLevel,
        reorderQty: p.reorderQty,
        suggestedOrderQty: suggestedOrderQty(p.onHand, p.reorderLevel, p.reorderQty),
        lastSupplierId: sup?.supplier_id ?? null,
        lastSupplierName: sup?.supplier_name ?? null,
      };
    })
    .sort((a, b) => a.onHand / Math.max(1, a.reorderLevel) - b.onHand / Math.max(1, b.reorderLevel) || a.productName.localeCompare(b.productName));
}

export async function expiring(db: Db, today: string, days: number, includeExpired: boolean): Promise<ExpiryAlert[]> {
  const last = new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const rows = await db
    .select({
      batchId: s.batches.id,
      batchNo: s.batches.batchNo,
      productId: s.batches.productId,
      productName: s.products.name,
      expiryDate: s.batches.expiryDate,
      unitCost: s.batches.unitCost,
      onHand: sql<number>`sum(${s.stockLevels.onHand})::int`,
    })
    .from(s.batches)
    .innerJoin(s.products, eq(s.products.id, s.batches.productId))
    .innerJoin(s.stockLevels, eq(s.stockLevels.batchId, s.batches.id))
    .where(and(sql`${s.batches.expiryDate} <= ${last}`, includeExpired ? undefined : sql`${s.batches.expiryDate} >= ${today}`))
    .groupBy(s.batches.id, s.products.name)
    .having(sql`sum(${s.stockLevels.onHand}) > 0`);
  return rows
    .map(({ unitCost, ...b }) => ({
      ...b,
      onHand: Number(b.onHand),
      daysToExpiry: daysUntil(b.expiryDate, today),
      expiryStatus: expiryStatus(b.expiryDate, today),
      value: multiplyMoney(unitCost, Number(b.onHand)),
    }))
    .sort((a, b) => a.daysToExpiry - b.daysToExpiry || a.productName.localeCompare(b.productName));
}

export const alertHandlers: Handlers = {
  lowStockAlerts: async ({ ctx }) => lowStock(ctx.db, todayOf(ctx.now)),
  placeStockAlerts: async ({ ctx }) => placeAlerts(ctx.db, todayOf(ctx.now)),
  expiringAlerts: async ({ query, ctx }) => expiring(ctx.db, todayOf(ctx.now), query.days, query.includeExpired === 'true'),
};

/* ---------- Daily email ---------- */

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export interface Email {
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export async function buildDigest(db: Db, now: Date): Promise<Email | null> {
  const settings = await loadSettings(db);
  if (!settings.lowStockEmailEnabled || !settings.alertEmails.length) return null;
  const today = todayOf(now);
  const days = Math.max(...settings.expiryWarningDays);
  const [low, places, exp] = await Promise.all([lowStock(db, today), placeAlerts(db, today), expiring(db, today, days, true)]);
  if (!low.length && !places.length && !exp.length) return null;
  const expired = exp.filter((e) => e.daysToExpiry < 0);
  const soon = exp.filter((e) => e.daysToExpiry >= 0);
  const parts = [low.length ? `${low.length} running low` : '', places.length ? `${places.length} to top up` : '', expired.length ? `${expired.length} expired` : '', soon.length ? `${soon.length} expiring soon` : ''].filter(Boolean);
  const subject = `${settings.clinicName}: ${parts.join(', ')}`;

  const lowLine = (a: LowStockAlert) => `${a.productName}: ${a.onHand} left (reorder at ${a.reorderLevel}), order ${a.suggestedOrderQty}${a.lastSupplierName ? ` from ${a.lastSupplierName}` : ''}`;
  const placeLine = (a: PlaceStockAlert) =>
    `${a.locationName}, ${a.productName}: ${a.onHand <= 0 ? 'none' : a.onHand} left${a.minLevel === null ? '' : ` (keep above ${a.minLevel})`}, ${a.fromLocationName ? `${a.elsewhere} elsewhere, move some from ${a.fromLocationName}` : 'none elsewhere, reorder'}`;
  const expLine = (e: ExpiryAlert) => `${e.productName}, batch ${e.batchNo}: ${e.onHand} ${e.daysToExpiry < 0 ? 'expired' : 'expire'} ${fmtDate(e.expiryDate)}`;
  const text = [
    `Stock alerts for ${fmtDate(today)}`,
    low.length ? `\nRunning low\n${low.map((a) => `- ${lowLine(a)}`).join('\n')}` : '',
    places.length ? `\nTop up from another place\n${places.map((a) => `- ${placeLine(a)}`).join('\n')}` : '',
    expired.length ? `\nExpired, take off the shelf\n${expired.map((e) => `- ${expLine(e)}`).join('\n')}` : '',
    soon.length ? `\nExpiring within ${days} days\n${soon.map((e) => `- ${expLine(e)}`).join('\n')}` : '',
    '\nYou get this because your address is listed under Users & settings. An administrator can turn it off there.',
  ]
    .filter(Boolean)
    .join('\n');
  const section = (title: string, items: string[]) =>
    items.length ? `<h3 style="margin:24px 0 8px;font-size:15px">${esc(title)}</h3><ul style="margin:0;padding-left:18px">${items.map((i) => `<li style="margin:4px 0">${esc(i)}</li>`).join('')}</ul>` : '';
  const html = `<div style="font-family:system-ui,sans-serif;color:#2a2622;max-width:560px">
<p style="font-size:13px;color:#6b625a;margin:0">${esc(settings.clinicName)}</p>
<h2 style="margin:4px 0 0;font-size:20px">Stock alerts for ${esc(fmtDate(today))}</h2>
${section('Running low', low.map(lowLine))}
${section('Top up from another place', places.map(placeLine))}
${section('Expired, take off the shelf', expired.map(expLine))}
${section(`Expiring within ${days} days`, soon.map(expLine))}
<p style="font-size:12px;color:#6b625a;margin-top:28px">You get this because your address is listed under Users &amp; settings. An administrator can turn it off there.</p>
</div>`;
  return { to: settings.alertEmails, subject, text, html };
}

export type Mailer = (email: Email) => Promise<void>;

export function mailerFor(config: Config, log: (msg: string) => void): Mailer {
  if (!config.resendApiKey) return async (e) => log(`Email not sent (RESEND_API_KEY is not set). To: ${e.to.join(', ')}. Subject: ${e.subject}\n${e.text}`);
  return async (e) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${config.resendApiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: config.mailFrom, to: e.to, subject: e.subject, text: e.text, html: e.html }),
    });
    if (!res.ok) throw new Error(`Email service answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  };
}

const LAST_SENT_KEY = 'dailyDigestLastSent';

/**
 * Send today's alert email if it is due: on or after the configured hour, not
 * yet sent today. Safe to call often (every few minutes) and from several
 * servers: the "sent" mark is claimed in the database before sending.
 */
export async function runDailyDigest(db: Db, config: Config, send: Mailer, now = new Date()): Promise<'sent' | 'not_due' | 'nothing'> {
  if (now.getUTCHours() < config.digestHour) return 'not_due';
  const today = todayOf(now);
  const claimed = await db
    .insert(s.settings)
    .values({ key: LAST_SENT_KEY, value: today })
    .onConflictDoUpdate({ target: s.settings.key, set: { value: today, updatedAt: now.toISOString() }, setWhere: sql`${s.settings.value} <> ${JSON.stringify(today)}::jsonb` })
    .returning({ key: s.settings.key });
  if (!claimed.length) return 'not_due';
  try {
    const email = await buildDigest(db, now);
    if (!email) {
      // Nothing to say yet (or emails are off): look again on the next run.
      await db.delete(s.settings).where(eq(s.settings.key, LAST_SENT_KEY));
      return 'nothing';
    }
    await send(email);
    return 'sent';
  } catch (err) {
    // Let the next run try again.
    await db.delete(s.settings).where(eq(s.settings.key, LAST_SENT_KEY));
    throw err;
  }
}
