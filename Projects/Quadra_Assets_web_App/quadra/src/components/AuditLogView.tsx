import { useState, useEffect, Fragment } from 'react';
import { supabase } from '../supabaseClient';
import { formatDateKey } from '../lib/dues';
import { formatCurrency } from '../lib/currency';
import { getContainerBg } from '../lib/theme';
import LoadError from './LoadError';

interface AuditLogViewProps {
  isDarkMode: boolean;
}

interface AuditLogRow {
  id: string;
  actor_name: string | null;
  action: string;
  target_description: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

const PAGE_SIZE = 25;

const ACTION_LABELS: Record<string, string> = {
  dues_logged: 'Dues Logged',
  dues_removed: 'Dues Removed',
  dues_corrected: 'Dues Corrected',
  portfolio_logged: 'Portfolio Logged',
  portfolio_valued: 'Investment Value Updated',
  investment_auto_price: 'Automatic Price Changed',
  investment_sold: 'Investment Sold',
  investment_lost: 'Investment Lost',
  investment_sale_undone: 'Investment Sale Undone',
  investment_corrected: 'Investment Corrected',
  investment_removed: 'Investment Removed',
  document_uploaded: 'Document Uploaded',
  ledger_added: 'Ledger Entry Added',
  ledger_updated: 'Ledger Entry Corrected',
  ledger_removed: 'Ledger Entry Removed',
  member_role_changed: 'Role Changed',
  member_status_changed: 'Status Changed',
  member_name_changed: 'Name Changed',
  member_rejected: 'Member Rejected',
  member_2fa_cleared: '2FA Cleared',
  staff_two_factor_confirmed: 'Staff Two-Factor Confirmed',
  member_email_sent: 'Members Emailed',
  member_invited: 'Member Invited',
  member_invite_cancelled: 'Invitation Cancelled',
  account_deleted: 'Account Deleted',
  dues_rate_changed: 'Dues Amount Changed',
  dues_rate_removed: 'Dues Change Removed',
  dues_start_changed: 'Dues Start Changed',
  dues_months_adjusted: 'Dues Months Adjusted',
  document_updated: 'Document Edited',
  document_file_replaced: 'File Replaced',
  document_archived: 'Document Archived',
  document_restored: 'Document Restored',
  document_deleted_permanently: 'Document Deleted',
  document_downloaded: 'Document Downloaded',
  email_change_requested: 'Email Change Requested',
  email_change_declined: 'Email Change Declined',
  email_changed: 'Sign-in Email Changed',
  email_flagged: 'Email Flagged',
  email_unflagged: 'Email Unflagged',
};

// ---------------------------------------------------------------------
// Turning the stored details into something a person can read.
// ---------------------------------------------------------------------
const ghs = (value: unknown) => formatCurrency(Number(value) || 0, 'GHS');

function formatMonth(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const [year, month] = value.split('-').map(Number);
  if (!year || !month) return null;
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function humanizeKey(key: string): string {
  const spaced = key.replace(/_/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function humanizeValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function docTypeLabel(value: unknown): string {
  if (value === 'minutes') return 'Board Minutes';
  if (value === 'records') return 'Corporate Records';
  return humanizeValue(value);
}

/** Stored file names start with a timestamp; show just the readable part. */
function readableFileName(value: unknown): string {
  return typeof value === 'string' ? value.replace(/^\d{10,}_/, '') : humanizeValue(value);
}

interface EntryDescription {
  summary: string | null;
  fields: [string, string][];
}

function describeEntry(action: string, details: Record<string, unknown>): EntryDescription {
  const month = formatMonth(details.due_month);

  switch (action) {
    case 'dues_logged':
      return {
        summary: `${ghs(details.amount_paid_ghs)}${month ? ` paid in ${month}` : ''}`,
        fields: [
          ['Amount', ghs(details.amount_paid_ghs)],
          ...(month ? ([['Payment month', month]] as [string, string][]) : []),
        ],
      };

    case 'dues_removed':
      return {
        summary: `Removed ${ghs(details.amount_paid_ghs)}${month ? ` (paid in ${month})` : ''}`,
        fields: [
          ['Amount removed', ghs(details.amount_paid_ghs)],
          ...(month ? ([['Payment month', month]] as [string, string][]) : []),
        ],
      };

    case 'dues_corrected': {
      const oldMonth = formatMonth(details.old_month) ?? 'Not set';
      const newMonth = formatMonth(details.new_month) ?? 'Not set';
      return {
        summary: `Corrected from ${ghs(details.old_amount)} to ${ghs(details.new_amount)}`,
        fields: [
          ['Amount', `${ghs(details.old_amount)} → ${ghs(details.new_amount)}`],
          ...(oldMonth !== newMonth ? ([['Payment month', `${oldMonth} → ${newMonth}`]] as [string, string][]) : []),
          ['Reason', humanizeValue(details.reason)],
        ],
      };
    }

    case 'member_role_changed':
    case 'member_status_changed':
    case 'member_name_changed':
    case 'email_changed':
    case 'email_change_requested':
    case 'email_change_declined':
      return {
        summary: `${humanizeValue(details.from)} → ${humanizeValue(details.to)}`,
        fields: [['Previously', humanizeValue(details.from)], ['Now', humanizeValue(details.to)]],
      };

    case 'ledger_added':
      return {
        summary: `${humanizeKey(String(details.entry_type ?? 'ledger'))} entry, ${ghs(details.amount_in_ghs)}`,
        fields: [
          ['Category', humanizeValue(details.category)],
          ['Amount', ghs(details.amount_in_ghs)],
          ['Status', humanizeValue(details.status)],
        ],
      };

    case 'dues_rate_changed': {
      const from = formatMonth(details.effective_from);
      const previous = details.previous_amount != null ? ghs(details.previous_amount) : null;
      return {
        summary: `Monthly dues set to ${ghs(details.amount)}${from ? ` from ${from}` : ''}`,
        fields: [
          ['New amount', ghs(details.amount)],
          ...(previous ? ([['Previous amount', previous]] as [string, string][]) : []),
          ...(from ? ([['Applies from', from]] as [string, string][]) : []),
        ],
      };
    }

    case 'dues_rate_removed': {
      const from = formatMonth(details.effective_from);
      return {
        summary: `Scheduled change to ${ghs(details.amount)}${from ? ` from ${from}` : ''} removed`,
        fields: [],
      };
    }

    case 'dues_start_changed': {
      const from = formatMonth(details.from);
      const to = formatMonth(details.to);
      return {
        summary: to
          ? (from ? `Dues start moved from ${from} to ${to}` : `Dues start set to ${to}`)
          : 'Dues start cleared (nothing owed until a new start month is set)',
        fields: [['Previously', from ?? 'Not set'], ['Now', to ?? 'Not set']],
      };
    }

    case 'dues_months_adjusted': {
      const from = formatMonth(details.from);
      const to = formatMonth(details.to);
      const range = from === to ? `${from}` : `${from} to ${to}`;
      const members = (Array.isArray(details.members) ? details.members : []) as { name: string; owed_before: number; owed_after: number }[];
      const payBy = typeof details.pay_by === 'string' ? formatDateKey(details.pay_by) : null;
      return {
        summary: details.action === 'clear' ? `Cleared unpaid dues, ${range}`
          : details.action === 'top_up' ? `Unpaid dues, ${range}, turned into a top-up${payBy ? ` to pay by ${payBy}` : ''}`
          : `Earlier change undone, ${range}`,
        fields: [
          ...members.map((m): [string, string] => [m.name, `Owed ${ghs(m.owed_before)} → ${ghs(m.owed_after)}`]),
          ['Reason', humanizeValue(details.reason)],
        ],
      };
    }

    case 'document_uploaded': {
      const type = details.doc_type === 'minutes' ? 'Board Minutes' : details.doc_type === 'records' ? 'Corporate Records' : humanizeValue(details.doc_type);
      return { summary: `Uploaded to ${type}`, fields: [['Filed under', type]] };
    }

    case 'staff_two_factor_confirmed':
      return { summary: `Let in as ${humanizeValue(details.tier)}`, fields: [['Permission tier', humanizeValue(details.tier)]] };

    case 'member_2fa_cleared': {
      const removed = Number(details.factors_removed) || 0;
      const failed = Number(details.factors_failed) || 0;
      const fields: [string, string][] = [['Authenticators removed', String(removed)]];
      if (failed > 0) fields.push(['Could not be removed', String(failed)]);
      if (details.reason) fields.push(['Reason given', humanizeValue(details.reason)]);
      return {
        summary: `Removed ${removed} authenticator${removed === 1 ? '' : 's'}${failed > 0 ? `, ${failed} failed` : ''}`,
        fields,
      };
    }

    case 'portfolio_logged':
      return {
        summary: `${humanizeValue(details.asset_class)} position, ${ghs(details.invested_amount_ghs)} invested`,
        fields: [
          ['Asset class', humanizeValue(details.asset_class)],
          ['Amount invested', ghs(details.invested_amount_ghs)],
        ],
      };

    case 'portfolio_valued': {
      const currency = String(details.currency ?? 'GHS');
      const inCurrency = (value: unknown) => `${currency} ${(Number(value) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return {
        summary: `Value changed from ${ghs(details.old_value_ghs)} to ${ghs(details.new_value_ghs)}`,
        fields: [
          ['Current value', `${ghs(details.old_value_ghs)} → ${ghs(details.new_value_ghs)}`],
          ...(currency !== 'GHS' ? ([
            [`In ${currency}`, `${inCurrency(details.old_value)} → ${inCurrency(details.new_value)}`],
            ['Exchange rate', `1 ${currency} = ${ghs(details.fx_rate)}`],
          ] as [string, string][]) : []),
          ['Where it comes from', humanizeValue(details.reason)],
        ],
      };
    }

    case 'investment_auto_price':
      return {
        summary: details.to ? `Follows the Ghana Stock Exchange price of ${humanizeValue(details.to)}` : 'Automatic price turned off',
        fields: details.from ? [['Previous code', humanizeValue(details.from)]] : [],
      };

    case 'investment_sold':
    case 'investment_lost':
    case 'investment_sale_undone': {
      const result = Number(details.received_ghs) - Number(details.cost_ghs);
      const resultText = `${result < 0 ? 'Loss' : 'Gain'} of ${ghs(Math.abs(result))}`;
      return {
        summary: action === 'investment_sale_undone' ? `Taken back: ${resultText.toLowerCase()}` : resultText,
        fields: [
          ['Date', formatDateKey(String(details.date))],
          ...(details.units != null ? ([['Shares', Number(details.units).toLocaleString()]] as [string, string][]) : []),
          ['Received', ghs(details.received_ghs)],
          ['Cost', ghs(details.cost_ghs)],
          ['Note', humanizeValue(details.reason)],
        ],
      };
    }

    case 'investment_removed':
      return {
        summary: `Removed ${ghs(details.invested_amount_ghs)}`,
        fields: [
          ['Asset class', humanizeValue(details.asset_class)],
          ['Cost', ghs(details.invested_amount_ghs)],
          ['Value', ghs(details.current_valuation_ghs)],
          ...(details.units != null ? ([['Shares', Number(details.units).toLocaleString()]] as [string, string][]) : []),
          ...(details.purchased_on ? ([['Bought on', formatDateKey(String(details.purchased_on))]] as [string, string][]) : []),
          ['Reason', humanizeValue(details.reason)],
        ],
      };

    case 'investment_corrected': {
      const changes = (details.changes ?? {}) as Record<string, { from?: unknown; to?: unknown }>;
      const labels: Record<string, string> = {
        vehicle_name: 'Name', asset_class: 'Class', purchased_on: 'Purchase date', units: 'Shares', invested_base_currency: 'Currency',
        input_invested_amount: 'Cost as entered', invested_amount_ghs: 'Cost in GHS', current_valuation_ghs: 'Value in GHS',
      };
      const show = (key: string, value: unknown) =>
        key.endsWith('_ghs') ? ghs(value) : key === 'purchased_on' && value ? formatDateKey(String(value)) : typeof value === 'number' ? value.toLocaleString() : humanizeValue(value);
      const keys = Object.keys(labels).filter(key => changes[key]);
      return {
        summary: `Changed: ${keys.map(key => labels[key].charAt(0).toLowerCase() + labels[key].slice(1)).join(', ')}`,
        fields: [
          ...keys.map(key => [labels[key], `${show(key, changes[key].from)} → ${show(key, changes[key].to)}`] as [string, string]),
          ['Reason', humanizeValue(details.reason)],
        ],
      };
    }

    case 'ledger_removed':
      return {
        summary: `Removed ${ghs(details.amount_in_ghs)}`,
        fields: [
          ['Ledger', humanizeKey(String(details.entry_type ?? '—'))],
          ['Category', humanizeValue(details.category)],
          ['Amount removed', ghs(details.amount_in_ghs)],
          ...(details.base_currency !== 'GHS' ? ([['Entered as', `${details.base_currency} ${Number(details.input_amount).toLocaleString()}`]] as [string, string][]) : []),
          ['Status', humanizeValue(details.status)],
          ...(typeof details.created_at === 'string' ? ([['Entered on', new Date(details.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })]] as [string, string][]) : []),
          ['Reason', humanizeValue(details.reason)],
        ],
      };

    case 'ledger_updated': {
      if (details.changes) {
        const changes = details.changes as Record<string, { from?: unknown; to?: unknown }>;
        const labels: Record<string, string> = {
          description: 'Description', category: 'Category', base_currency: 'Currency', input_amount: 'Amount as entered',
          amount_in_ghs: 'Amount in GHS', fx_rate_used: 'Exchange rate', status: 'Status',
        };
        const show = (key: string, value: unknown) =>
          key === 'amount_in_ghs' ? ghs(value) : typeof value === 'number' ? value.toLocaleString() : humanizeValue(value);
        const keys = Object.keys(labels).filter(key => changes[key]);
        return {
          summary: `${details.entry_type === 'liabilities' ? 'Liability' : 'Capital'} entry corrected: ${keys.map(key => labels[key].replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())).join(', ')}`,
          fields: [
            ...keys.map(key => [labels[key], `${show(key, changes[key].from)} → ${show(key, changes[key].to)}`] as [string, string]),
            ['Reason', humanizeValue(details.reason)],
          ],
        };
      }
      const statusChanged = details.old_status && details.new_status && details.old_status !== details.new_status;
      return {
        summary: `${humanizeKey(String(details.entry_type ?? 'ledger'))} entry, ${ghs(details.amount_in_ghs)}${statusChanged ? `: ${details.old_status} → ${details.new_status}` : ''}`,
        fields: [
          ['Ledger', humanizeKey(String(details.entry_type ?? '—'))],
          ['Amount', ghs(details.amount_in_ghs)],
          ...(statusChanged ? ([['Status', `${details.old_status} → ${details.new_status}`]] as [string, string][]) : []),
        ],
      };
    }

    case 'document_updated': {
      const changes = (details.changes ?? {}) as Record<string, { from?: unknown; to?: unknown }>;
      const labels: Record<string, string> = { title: 'Title', note: 'Note', category: 'Category' };
      const show = (key: string, value: unknown) => (key === 'category' ? docTypeLabel(value) : humanizeValue(value));
      const entries = Object.entries(changes);
      return {
        summary: entries.length > 0 ? `Edited ${entries.map(([key]) => (labels[key] ?? humanizeKey(key)).toLowerCase()).join(', ')}` : 'Edited',
        fields: entries.map(([key, change]) => [
          labels[key] ?? humanizeKey(key),
          `${show(key, change?.from)} → ${show(key, change?.to)}`,
        ] as [string, string]),
      };
    }

    case 'document_file_replaced':
      return {
        summary: 'File replaced (the previous file is kept on record)',
        fields: [
          ['Previous file', readableFileName(details.previous_file)],
          ['New file', readableFileName(details.new_file)],
          ...(details.previous_size ? ([['Previous size', humanizeValue(details.previous_size)]] as [string, string][]) : []),
          ...(details.new_size ? ([['New size', humanizeValue(details.new_size)]] as [string, string][]) : []),
        ],
      };

    case 'document_archived':
      return {
        summary: details.reason ? `Moved to the archive: ${humanizeValue(details.reason)}` : 'Moved to the archive',
        fields: [
          ['Category', docTypeLabel(details.doc_type)],
          ...(details.reason ? ([['Reason', humanizeValue(details.reason)]] as [string, string][]) : []),
        ],
      };

    case 'document_restored':
      return { summary: 'Restored from the archive', fields: [['Category', docTypeLabel(details.doc_type)]] };

    case 'document_deleted_permanently': {
      const files = Array.isArray(details.storage_paths) ? details.storage_paths.length : 0;
      return {
        summary: 'Permanently deleted',
        fields: [
          ['Category', docTypeLabel(details.doc_type)],
          ...(details.archived_by ? ([['Archived by', humanizeValue(details.archived_by)]] as [string, string][]) : []),
          ...(details.archive_reason ? ([['Archive reason', humanizeValue(details.archive_reason)]] as [string, string][]) : []),
          ...(files > 0 ? ([['Files removed', String(files)]] as [string, string][]) : []),
        ],
      };
    }

    case 'document_downloaded':
      return { summary: 'Downloaded', fields: [['Category', docTypeLabel(details.doc_type)]] };

    case 'member_email_sent': {
      const recipients = Array.isArray(details.recipients) ? details.recipients.map(String) : [];
      return {
        summary: `Emailed ${recipients.length} member${recipients.length === 1 ? '' : 's'}`,
        fields: [['Sent to', recipients.join(', ')], ['Message', humanizeValue(details.message)]],
      };
    }

    case 'member_invited':
      return { summary: 'Invited to create an account', fields: [] };

    case 'member_invite_cancelled':
      return { summary: 'Invitation cancelled', fields: [] };

    case 'account_deleted':
      return { summary: 'Member deleted their own account', fields: [] };

    case 'email_flagged':
      return {
        summary: `Flagged ${humanizeValue(details.email)}`,
        fields: [
          ['Email', humanizeValue(details.email)],
          ['Reason', humanizeValue(details.reason)],
        ],
      };

    case 'email_unflagged': {
      const fields: [string, string][] = [['Email', humanizeValue(details.email)]];
      if (details.original_reason) fields.push(['Originally flagged for', humanizeValue(details.original_reason)]);
      if (details.note) fields.push(['Note', humanizeValue(details.note)]);
      return { summary: `Cleared flag on ${humanizeValue(details.email)}`, fields };
    }

    default:
      // Unknown action: still readable, never raw JSON. Internal ids are hidden.
      return {
        summary: null,
        fields: Object.entries(details)
          .filter(([key]) => key !== 'id' && !key.endsWith('_id'))
          .map(([key, value]) => [humanizeKey(key), humanizeValue(value)] as [string, string]),
      };
  }
}

/** Removes characters that would break the comma-separated filter syntax. */
const sanitizeSearch = (value: string) => value.replace(/[,()"\\]/g, ' ').trim();

export default function AuditLogView({ isDarkMode }: AuditLogViewProps) {
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [actionFilter, setActionFilter] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const containerBg = getContainerBg(isDarkMode);
  const inputBgStyle = `px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden transition-colors ${isDarkMode ? 'bg-raised border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`;
  const badgeStyle = `px-2 py-0.5 rounded-md text-2xs font-semibold whitespace-nowrap ${isDarkMode ? 'bg-raised text-slate-300 border border-slate-800' : 'bg-slate-100 text-slate-700 border border-slate-200'}`;

  useEffect(() => {
    const loadAuditLog = async () => {
      try {
        setIsLoading(true);
        const from = page * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;

        // RLS (is_admin(), Section J) is the real enforcement here —
        // this page simply won't return rows for anyone else, even if
        // someone bypassed the Sidebar's Admin-only gate somehow.
        let query = supabase
          .from('audit_log')
          .select('id, actor_name, action, target_description, details, created_at', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(from, to);

        if (actionFilter) query = query.eq('action', actionFilter);
        const safeSearch = sanitizeSearch(searchFilter);
        if (safeSearch) {
          query = query.or(`actor_name.ilike.%${safeSearch}%,target_description.ilike.%${safeSearch}%`);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        setRows(data || []);
        setTotalCount(count || 0);
        setHasLoadError(false);
      } catch (err) {
        console.error('Failed loading audit log:', err);
        setHasLoadError(true);
      } finally {
        setIsLoading(false);
      }
    };
    loadAuditLog();
  }, [page, actionFilter, searchFilter, reload]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const formatWhen = (iso: string) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });

  /** Readable detail panel shared by the table and the mobile cards. */
  const renderDetails = (row: AuditLogRow) => {
    if (!row.details) return null;
    const { summary, fields } = describeEntry(row.action, row.details);
    return (
      <div className={`p-3 rounded-lg text-xs space-y-2 ${isDarkMode ? 'bg-raised text-slate-300' : 'bg-white text-slate-700 border border-slate-200'}`}>
        {summary && <p className={`font-semibold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>{summary}</p>}
        {fields.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {fields.map(([label, value]) => (
              <Fragment key={label}>
                <dt className="text-slate-500">{label}</dt>
                <dd className="wrap-break-word">{value}</dd>
              </Fragment>
            ))}
          </dl>
        )}
        {!summary && fields.length === 0 && <p className="text-slate-500">No further details recorded.</p>}
      </div>
    );
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div>
        <h2 className={`text-2xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Audit log</h2>
        <p className="text-sm text-soft mt-1">A read-only record of sensitive actions.</p>
      </div>

      <div className={`p-4 sm:p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-4">
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <input type="text" placeholder="Search actor or target..." value={searchFilter} onChange={(e) => { setSearchFilter(e.target.value); setPage(0); }} className={`${inputBgStyle} w-full sm:w-60`} />
            <select value={actionFilter} onChange={(e) => { setActionFilter(e.target.value); setPage(0); }} className={`${inputBgStyle} w-full sm:w-auto`}>
              <option value="">All actions</option>
              {Object.entries(ACTION_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        {isLoading ? (
          <p className="text-xs text-slate-500 text-center py-8">Loading audit trail...</p>
        ) : hasLoadError ? (
          <LoadError message="The audit log could not be loaded." onRetry={() => setReload(n => n + 1)} />
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-8">No audit entries found.</p>
        ) : (
          <>
            {/* Desktop / tablet table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className={`border-b text-2xs font-bold text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                    <th className="pb-3 pl-2">When</th>
                    <th className="pb-3">Actor</th>
                    <th className="pb-3">Action</th>
                    <th className="pb-3">Target</th>
                    <th className="pb-3 pr-2 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
                  {rows.map((row) => (
                    <Fragment key={row.id}>
                      <tr className="hover:bg-slate-500/5 transition-colors">
                        <td className="py-3 pl-2 pr-3 text-2xs text-slate-400 whitespace-nowrap">{formatWhen(row.created_at)}</td>
                        <td className={`py-3 pr-3 text-xs font-medium ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.actor_name || 'System'}</td>
                        <td className="py-3 pr-3"><span className={badgeStyle}>{ACTION_LABELS[row.action] || humanizeKey(row.action)}</span></td>
                        <td className="py-3 pr-3 text-xs text-slate-400 max-w-xs wrap-break-word">{row.target_description || '—'}</td>
                        <td className="py-3 pr-2 text-right">
                          {row.details && (
                            <button type="button" onClick={() => setExpandedId(expandedId === row.id ? null : row.id)} className="text-2xs font-semibold text-indigo-400 hover:underline cursor-pointer">
                              {expandedId === row.id ? 'Hide' : 'View'}
                            </button>
                          )}
                        </td>
                      </tr>
                      {expandedId === row.id && row.details && (
                        <tr>
                          <td colSpan={5} className={`px-2 pb-3 ${isDarkMode ? 'bg-surface' : 'bg-slate-50'}`}>{renderDetails(row)}</td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone cards */}
            <div className="md:hidden space-y-3">
              {rows.map((row) => (
                <div key={row.id} className={`rounded-xl border p-4 space-y-2 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={badgeStyle}>{ACTION_LABELS[row.action] || humanizeKey(row.action)}</span>
                    <span className="text-2xs text-slate-500 text-right">{formatWhen(row.created_at)}</span>
                  </div>
                  <p className={`text-xs font-semibold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.actor_name || 'System'}</p>
                  <p className="text-xs text-slate-400 wrap-break-word">{row.target_description || '—'}</p>
                  {row.details && (
                    <>
                      <button type="button" onClick={() => setExpandedId(expandedId === row.id ? null : row.id)} className="text-2xs font-semibold text-indigo-400 cursor-pointer">
                        {expandedId === row.id ? 'Hide details' : 'View details'}
                      </button>
                      {expandedId === row.id && renderDetails(row)}
                    </>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        <div className={`flex items-center justify-between gap-3 pt-4 mt-4 border-t text-xs ${isDarkMode ? 'border-slate-800/40' : 'border-slate-200'}`}>
          <span className="text-slate-500">
            {hasLoadError ? '' : totalCount === 0 ? 'No entries' : `Page ${page + 1} of ${totalPages} · ${totalCount} entries`}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0 || isLoading} className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>Previous</button>
            <button type="button" onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1 || isLoading} className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>Next</button>
          </div>
        </div>
      </div>
    </div>
  );
}