/**
 * The audit log in plain words. An entry holds the stored record before and after; this
 * turns it into one sentence, and into the details worth reading. Nothing here may show an
 * id, a field name or raw data: what cannot be put into words is left out.
 */
import { formatGHS, ROLE_LABELS, SERVICE_DESCRIPTION_LABEL, type AuditAction, type AuditEntry } from '@vednan/shared';
import { ADJUSTMENT_LABEL, capitalise, formatDate, formatFullDateTime, formatInt, METHOD_LABEL, PAYMENT_STATUS_LABEL, REGISTER_LABEL, REPORT_TITLE } from './format.ts';

type Rec = Record<string, unknown>;
type Value = string | string[];
/** One line of the details: what it is now, or what it was and what it became. */
export type Detail = { label: string; value: Value } | { label: string; from: Value | null; to: Value | null };

/** For the filter. */
export const ACTION_LABEL: Record<AuditAction, string> = {
  sign_in: 'Signed in',
  sign_in_failed: 'Failed sign-in',
  sign_out: 'Signed out',
  create: 'Added',
  update: 'Changed',
  delete: 'Deleted',
  void: 'Deleted', // before deleting became one step
  receive: 'Received stock',
  approve: 'Approved',
  reject: 'Rejected',
  clear_cheque: 'Cleared a cheque',
  export: 'Downloaded',
  backup: 'Backup',
  restore: 'Restored',
  disable: 'Removed access',
  enable: 'Gave access back',
  lockout: 'Locked out',
  reset_pin: 'Reset a PIN or password',
  role_change: 'Changed a role',
};

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
const record = (e: AuditEntry): Rec => ({ ...e.before, ...e.after });
const money = (r: Rec) => (str(r.total ?? r.amount) ? formatGHS(String(r.total ?? r.amount)) : null);
const named = (e: AuditEntry, id: unknown) => (typeof id === 'string' ? e.names[id] : undefined);
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' ');
/** "to Ernest Chemists"; an entry without a supplier is already "for Generator servicing". */
const whom = (word: string, name: string | null | undefined) => (name ? (name.startsWith('for ') ? name : `${word} ${name}`) : null);

function paymentName(e: AuditEntry, the: 'a' | 'the') {
  const r = record(e);
  const to = whom('to', named(e, r.invoiceId));
  if (r.method === 'cheque') return join(the === 'a' ? 'a' : 'the', money(r), 'cheque', to, str(r.chequeNo) && `(number ${String(r.chequeNo)})`);
  const how = METHOD_LABEL[r.method as keyof typeof METHOD_LABEL] as string | undefined;
  return join(the, money(r), how && (r.method === 'momo' ? how : how.toLowerCase()), 'payment', to);
}

function entryName(e: AuditEntry, the: 'a' | 'the') {
  const r = record(e);
  const who = str(r.supplier) ?? named(e, r.supplierId) ?? named(e, e.entityId);
  return join(the, money(r), who?.startsWith('for ') ? 'entry' : 'purchase', whom('from', who));
}

/** What the record is called, in the middle of a sentence. */
function thing(e: AuditEntry, the: 'a' | 'the' = 'the'): string {
  const r = record(e);
  // An edit may have changed the name; the sentence uses the one people knew.
  const name = str(e.before?.name) ?? str(e.after?.name) ?? named(e, e.entityId);
  switch (e.entity) {
    case 'payment':
      return paymentName(e, the);
    case 'invoice':
      return entryName(e, the);
    case 'product':
      return `the product ${named(e, e.entityId) ?? name ?? ''}`.trim();
    case 'user':
      return e.entityId && e.entityId === e.userId ? 'their own account' : name ? `${name}’s account` : 'an account';
    case 'device':
      return `the device ${named(e, e.entityId) ?? name ?? ''}`.trim();
    case 'count':
      return join('the stock count', whom('at', named(e, e.entityId) ?? named(e, r.locationId)));
    case 'adjustment':
      return join('the stock adjustment', whom('for', named(e, r.batchId)));
    case 'settings':
      return 'the clinic settings';
    case 'supplier':
    case 'bank':
    case 'category':
    case 'location':
      return `the ${e.entity} ${name ?? ''}`.trim();
    default:
      return `a ${e.entity.replace(/_/g, ' ')}`;
  }
}

function created(e: AuditEntry) {
  const r = record(e);
  const n = Array.isArray(r.lines) ? r.lines.length : 0;
  const items = n === 1 ? itemName(e, (r.lines as Rec[])[0]!) : `${n} items`;
  switch (e.entity) {
    case 'invoice':
    case 'payment':
      return `recorded ${thing(e, 'a')}`;
    case 'issue':
      return join('issued', items, whom('to', str(r.issuedTo)));
    case 'transfer':
      return join('moved', items, whom('from', named(e, r.fromLocationId)), whom('to', named(e, r.toLocationId)));
    case 'adjustment':
      return join('asked for a stock adjustment', whom('for', named(e, r.batchId)));
    case 'count':
      return join('started a stock count', whom('at', named(e, r.locationId) ?? named(e, e.entityId)));
    case 'user':
      return `added ${named(e, e.entityId) ?? str(r.name) ?? 'someone'} as a user`;
    case 'device':
      return join('asked to sign in on a new device', str(r.name) && `(${String(r.name)})`);
    case 'import':
      return 'brought in the records from the old register';
    default:
      return `added ${thing(e)}`;
  }
}

function changed(e: AuditEntry) {
  const a = e.after ?? {};
  if (e.entity === 'payment' && a.status === 'bounced') return `marked ${thing(e)} as bounced`;
  if (e.entity === 'count' && a.status === 'submitted') return `sent ${thing(e)} for approval`;
  if (e.entity === 'device' && a.revoked) return `stopped ${thing(e)} from signing in`;
  if (e.entity === 'user') {
    if (a.pinChanged) return 'changed their own PIN';
    if (a.passwordChanged) return 'changed their own password';
    if (a.recoveryCodeUsed) return 'used a recovery code to sign in';
    if (a.mfaEnabled === true && !e.before) return 'set up the authenticator app';
    if (typeof a.phoneAlerts === 'boolean') return `switched phone notifications ${a.phoneAlerts ? 'on' : 'off'}`;
  }
  if (e.entity === 'product' && 'minLevel' in a) return join(`changed the minimum stock of ${named(e, e.entityId) ?? 'a product'}`, whom('at', named(e, a.locationId)));
  if (e.entity === 'settings' && !same(e.before?.webAddressExpiresOn, a.webAddressExpiresOn)) return 'entered a new expiry date for the web address';
  return `changed ${thing(e)}`;
}

/** The sentence without the person, who is shown before it: "deleted the GH₵ 200.00 cash payment to Ernest Chemists". */
export function auditSentence(e: AuditEntry): string {
  const r = record(e);
  const person = named(e, e.entityId);
  switch (e.action) {
    case 'sign_in':
      return 'signed in';
    case 'sign_out':
      return 'signed out';
    case 'sign_in_failed':
      return 'tried to sign in, but it did not work';
    case 'lockout':
      return 'was locked out after too many wrong tries';
    case 'create':
      return created(e);
    case 'update':
      return changed(e);
    case 'delete':
    case 'void':
      return `deleted ${thing(e)}`;
    case 'restore':
      return e.entity === 'database' ? 'put back the data from a backup' : `restored ${thing(e)}`;
    case 'receive':
      return `received ${thing(e)} into stock`;
    case 'approve':
      return `approved ${thing(e)}`;
    case 'reject':
      return e.entity === 'count' ? `sent back ${thing(e)} to be counted again` : `rejected ${thing(e)}`;
    case 'clear_cheque':
      return `marked ${thing(e)} as cleared`;
    case 'export': {
      const title = REPORT_TITLE[r.name as keyof typeof REPORT_TITLE] as string | undefined;
      const what = r.name === 'purchase-register' ? 'the purchase register' : title ? `the ${title} report` : 'a report';
      return join('downloaded', what, r.format === 'pdf' ? 'as PDF' : r.format === 'xlsx' && 'as Excel');
    }
    case 'backup':
      return 'saved a backup of the data';
    case 'disable':
      return `removed ${person ? `${person}’s` : 'someone’s'} access`;
    case 'enable':
      return `gave ${person ?? 'someone'} access again`;
    case 'reset_pin':
      return `gave ${person ?? 'someone'} a new ${r.method === 'pin' ? 'PIN' : r.method === 'password' ? 'password' : 'PIN or password'}`;
    case 'role_change':
      return join('changed', person ? `${person}’s role` : 'a role', str(r.role) && `to ${ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? ''}`);
  }
}

/** Who did it. Backups run by themselves, and a wrong username belongs to nobody. */
export function auditPerson(e: AuditEntry) {
  if (e.userName) return e.userName;
  return e.action === 'sign_in_failed' ? 'Someone' : 'The system';
}

/* ---------- Details ---------- */

const LABEL: Record<string, string> = {
  invoiceId: 'Paid to',
  supplierId: 'Supplier',
  invoiceNo: 'Invoice number',
  invoiceDate: 'Purchase date',
  paidOn: 'Paid on',
  bankId: 'Bank',
  chequeNo: 'Cheque number',
  chequeDate: 'Date on the cheque',
  momoRef: 'MoMo reference',
  transferRef: 'Transfer reference',
  clearedOn: 'Date cleared',
  voidReason: 'Reason',
  receivedIntoLocationId: 'Received into',
  lines: 'Items',
  lineTotalsOverridden: 'Item totals typed in by hand',
  issuedTo: 'Issued to',
  fromLocationId: 'From',
  toLocationId: 'To',
  locationId: 'Place',
  batchId: 'Medicine',
  qtyChange: 'Change in stock',
  adjustments: 'Stock corrected',
  decisionNote: 'Note',
  minLevel: 'Least to keep there',
  genericName: 'Generic name',
  packSize: 'Pack size',
  categoryId: 'Category',
  reorderLevel: 'Reorder when down to',
  reorderQty: 'Quantity to reorder',
  isControlled: 'Controlled medicine',
  storageNotes: 'Storage notes',
  isActive: 'In use',
  contactPerson: 'Contact person',
  tin: 'TIN',
  clinicName: 'Clinic name',
  clinicAddress: 'Clinic address',
  clinicPhone: 'Clinic phone',
  clinicEmail: 'Clinic email',
  expiryWarningDays: 'Expiry warnings, days before',
  lowStockEmailEnabled: 'Low stock emails',
  alertEmails: 'Emails for alerts',
  sessionIdleMinutes: 'Sign out after, minutes',
  defaultLocationId: 'Usual place for new stock',
  webAddressExpiresOn: 'Web address expires on',
  greetingName: 'Dashboard greeting',
  mfaEnabled: 'Authenticator app',
  recoveryCodesLeft: 'Recovery codes left',
  minutes: 'Locked for, minutes',
  entries: 'Entries in it',
  file: 'File',
  uploaded: 'Copy kept online',
};
/** These speak for themselves with a capital letter. */
const PLAIN = new Set(['name', 'username', 'email', 'role', 'phone', 'address', 'notes', 'note', 'purpose', 'reason', 'brand', 'strength', 'form', 'unit', 'barcode', 'kind', 'type', 'supplier', 'register', 'total', 'amount', 'method', 'status', 'payments']);
const MONEY = new Set(['total', 'amount']);

const day = (v: string) => (v.length === 10 ? formatDate(v) : formatFullDateTime(v));
const tidyDates = (v: string) => v.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => formatDate(d));

function itemName(e: AuditEntry, line: Rec) {
  return join(typeof line.qty === 'number' && `${formatInt(line.qty)} ×`, named(e, line.batchId) ?? named(e, line.productId) ?? 'an item');
}

/** A stored value as people read it, or null when there is nothing worth showing. */
function show(e: AuditEntry, key: string, v: unknown): Value | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return key === 'qtyChange' && v > 0 ? `+${formatInt(v)}` : formatInt(v);
  if (Array.isArray(v)) {
    const items = v.flatMap((x) => {
      if (typeof x === 'string') return [tidyDates(x)];
      if (typeof x === 'number') return [formatInt(x)];
      if (x && typeof x === 'object' && 'qty' in x) return [key === 'adjustments' && Number(x.qty) > 0 ? `+${itemName(e, x as Rec)}` : itemName(e, x as Rec)];
      return [];
    });
    if (!items.length) return null;
    return v.every((x) => typeof x === 'number') ? items.join(', ') : items;
  }
  if (typeof v !== 'string') return null;
  if (key.endsWith('Id')) {
    const name = named(e, v);
    return name ? capitalise(name.replace(/^for /, '')) : null;
  }
  if (MONEY.has(key)) return formatGHS(v);
  if (key === 'method') return (METHOD_LABEL as Record<string, string>)[v] ?? capitalise(v);
  if (key === 'register') return (REGISTER_LABEL as Record<string, string>)[v] ?? capitalise(v);
  if (key === 'role') return (ROLE_LABELS as Record<string, string>)[v] ?? capitalise(v);
  if (key === 'status' && e.entity === 'payment') return (PAYMENT_STATUS_LABEL as Record<string, string>)[v] ?? capitalise(v);
  if (key === 'type' && e.entity === 'adjustment') return (ADJUSTMENT_LABEL as Record<string, string>)[v] ?? capitalise(v);
  if (['kind', 'type', 'form', 'unit', 'status'].includes(key)) return capitalise(v.replace(/_/g, ' '));
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(v)) return day(v);
  return v;
}

function worthShowing(e: AuditEntry, key: string, r: Rec) {
  if (!(key in LABEL) && !PLAIN.has(key)) return false;
  if (e.entity === 'payment' && (key === 'status' || key === 'clearedOn')) return e.action !== 'delete' && (r.method === 'cheque' || e.before?.method === 'cheque');
  if (key === 'status') return false; // the sentence already says it
  if (e.entity === 'count' && key === 'lines') return false;
  return true;
}

/** Services and allowances have wording of their own. */
const SERVICE_LABEL: Record<string, string> = { invoiceDate: 'Date', lines: SERVICE_DESCRIPTION_LABEL };
const label = (e: AuditEntry, key: string) =>
  key === 'invoiceId' && named(e, record(e).invoiceId)?.startsWith('for ') ? 'Paid for' : ((record(e).register === 'service' && SERVICE_LABEL[key]) || (LABEL[key] ?? capitalise(key)));
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function period(r: Rec): Detail {
  const [from, to] = [str(r.from), str(r.to)];
  return { label: 'Dates covered', value: from || to ? `${from ? formatDate(from) : 'The start'} to ${to ? formatDate(to) : 'that day'}` : 'All time' };
}

export function auditDetails(e: AuditEntry): Detail[] {
  const r = record(e);
  if (e.action === 'export') return [period(r)];
  if (e.action === 'sign_in') return r.method === 'pin' || r.method === 'password' ? [{ label: 'Signed in with', value: r.method === 'pin' ? 'PIN' : 'Password' }] : [];
  if (e.action === 'sign_in_failed') return str(r.username) ? [{ label: 'Username typed', value: String(r.username) }] : [];
  if (e.action === 'disable') return str(r.reason) ? [{ label: 'Reason', value: String(r.reason) }] : [];
  if (e.action === 'reset_pin') return r.mfaReset ? [{ label: 'Phone code', value: 'To be set up again on a new phone' }] : [];
  if (e.action === 'enable' || e.entity === 'device' || e.entity === 'import') return [];

  const keys = Object.keys(r).filter((k) => worthShowing(e, k, r));
  // An edit: only what changed.
  if (e.before && (e.action === 'update' || e.action === 'role_change')) {
    const { before, after } = { before: e.before, after: e.after ?? {} };
    const edits = keys.flatMap((k): Detail[] => {
      if (same(before[k], after[k])) return [];
      let [a, b] = [show(e, k, before[k]), show(e, k, after[k])];
      if (Array.isArray(a) && Array.isArray(b)) {
        // Of a list, only the lines that are not in both.
        const [was, now] = [a, b];
        a = was.filter((x) => !now.includes(x));
        b = now.filter((x) => !was.includes(x));
      }
      return same(a, b) ? [] : [{ label: label(e, k), from: a, to: b }];
    });
    // A bounced cheque: the reason is new, not a change from something else.
    return edits.map((d) => (d.label === 'Reason' && 'to' in d && !d.from && d.to ? { label: d.label, value: d.to } : d));
  }
  // After a restore the reason is gone from the record, but it is still worth knowing.
  const source: Rec = e.action === 'restore' ? { ...r, voidReason: e.before?.voidReason } : r;
  return keys.flatMap((k): Detail[] => {
    const v = source[k] === false ? null : show(e, k, source[k]);
    if (v === null || v === 'No') return [];
    return [{ label: k === 'voidReason' && e.action === 'restore' ? 'Why it was deleted' : label(e, k), value: v }];
  });
}
