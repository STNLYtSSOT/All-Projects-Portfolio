import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';
import Toast from './Toast';
import { useToast } from './useToast';

interface FlaggedEmailsPanelProps { isDarkMode: boolean; }

interface FlaggedRow {
  id: string;
  email: string;
  reason: string | null;
  flagged_at: string;
  total_count: number | string;
}

const PAGE_SIZE = 20;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function FlaggedEmailsPanel({ isDarkMode }: FlaggedEmailsPanelProps) {
  const [rows, setRows] = useState<FlaggedRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);

  const [searchFilter, setSearchFilter] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Add-flag form
  const [newEmail, setNewEmail] = useState('');
  const [newReason, setNewReason] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Unflag flow
  const [unflagTarget, setUnflagTarget] = useState<FlaggedRow | null>(null);
  const [unflagNote, setUnflagNote] = useState('');
  const [isUnflagging, setIsUnflagging] = useState(false);

  const { showToast, toastMessage, triggerToast } = useToast();

  // Wait for a pause in typing before querying, so every keystroke
  // doesn't fire a request.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchFilter.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchFilter]);

  useEffect(() => {
    const loadFlagged = async () => {
      try {
        setIsLoading(true);
        setLoadError(null);
        const { data, error } = await supabase.rpc('admin_list_flagged_emails', {
          p_search: debouncedSearch || null,
          p_limit: PAGE_SIZE,
          p_offset: page * PAGE_SIZE,
        });
        if (error) throw error;

        const list = (data ?? []) as FlaggedRow[];
        // The last row on a page was just cleared: step back one page.
        if (list.length === 0 && page > 0) {
          setPage(p => Math.max(0, p - 1));
          return;
        }
        setRows(list);
        setTotalCount(list.length > 0 ? Number(list[0].total_count) : 0);
      } catch (err) {
        console.error('Failed loading flagged emails:', err);
        setLoadError(err instanceof Error ? err.message : 'Could not load flagged emails.');
      } finally {
        setIsLoading(false);
      }
    };
    loadFlagged();
  }, [refresh, page, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const formatWhen = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });

  const handleAddFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    const email = newEmail.trim().toLowerCase();
    const reason = newReason.trim();
    if (!EMAIL_PATTERN.test(email)) { setAddError('Please enter a valid email address.'); return; }
    if (reason.length < 3) { setAddError('Please give a reason (at least 3 characters).'); return; }

    try {
      setIsAdding(true);
      // The database is the real gatekeeper: it checks Admin + verified 2FA,
      // and refuses emails that belong to an existing account.
      const { error } = await supabase.rpc('admin_flag_email', { p_email: email, p_reason: reason });
      if (error) throw error;

      triggerToast(`${email} has been flagged.`);
      setNewEmail('');
      setNewReason('');
      setPage(0);
      setRefresh(r => r + 1);
    } catch (err) {
      const message = err instanceof Error ? err.message : (err as { message?: string })?.message || 'Unknown error';
      setAddError(message);
    } finally {
      setIsAdding(false);
    }
  };

  const closeUnflagModal = () => {
    setUnflagTarget(null);
    setUnflagNote('');
  };

  const confirmUnflag = async () => {
    if (!unflagTarget) return;
    try {
      setIsUnflagging(true);
      const { error } = await supabase.rpc('admin_unflag_email', {
        p_id: unflagTarget.id,
        p_note: unflagNote.trim() || null,
      });
      if (error) throw error;

      triggerToast(`${unflagTarget.email} has been cleared and can sign up again.`);
      closeUnflagModal();
      setRefresh(r => r + 1);
    } catch (err) {
      const message = err instanceof Error ? err.message : (err as { message?: string })?.message || 'Unknown error';
      triggerToast(`Failed to clear flag: ${message}`, 5000);
    } finally {
      setIsUnflagging(false);
    }
  };

  const containerBg = getContainerBg(isDarkMode);
  const inputBgStyle = `px-3 py-2 rounded-lg text-xs border focus:outline-hidden transition-colors w-full ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500 focus:border-sky-500/60' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500'}`;
  const pagerBtn = `px-3 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`;

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Add flag */}
      <div className={`p-4 sm:p-6 rounded-2xl border ${containerBg}`}>
        <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Flag an email</h3>
        <p className="text-[11px] text-slate-400 mt-0.5 mb-4">
          Blocks an outside email from signing up or logging in until an admin clears it. Emails that already belong to an account can't be flagged here: use Manage Access to change their access, or Reject &amp; Remove to delete the account and flag the email together.
        </p>

        <form onSubmit={handleAddFlag} className="space-y-3">
          {addError && (
            <div className="p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl font-medium wrap-break-word">
              {addError}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-400">Email address</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                disabled={isAdding}
                placeholder="person@example.com"
                className={inputBgStyle}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-400">Reason (saved in the audit log)</label>
              <input
                type="text"
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                disabled={isAdding}
                maxLength={500}
                placeholder="e.g. Fraudulent application attempt"
                className={inputBgStyle}
                required
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isAdding}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-bold rounded-xl cursor-pointer transition-colors"
            >
              {isAdding ? 'Flagging...' : 'Flag email'}
            </button>
          </div>
        </form>
      </div>

      {/* List */}
      <div className={`p-4 sm:p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-4">
          <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Flagged emails</h3>
          <input
            type="text"
            placeholder="Search email or reason..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className={`${inputBgStyle} sm:w-64`}
          />
        </div>

        {loadError ? (
          <p className="text-xs text-rose-400 text-center py-8 wrap-break-word">{loadError}</p>
        ) : isLoading && rows.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-8">Loading flagged emails...</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-8">
            {debouncedSearch ? 'No flagged emails match your search.' : 'No emails are flagged.'}
          </p>
        ) : (
          <>
            {/* Desktop / tablet table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                    <th className="pb-3 pl-2">Email</th>
                    <th className="pb-3">Reason</th>
                    <th className="pb-3">Flagged</th>
                    <th className="pb-3 pr-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-500/5 transition-colors">
                      <td className={`py-3.5 pl-2 pr-3 text-xs font-semibold break-all ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.email}</td>
                      <td className="py-3.5 pr-3 text-xs text-slate-400 max-w-xs wrap-break-word">{row.reason || '—'}</td>
                      <td className="py-3.5 pr-3 text-[11px] text-slate-400 whitespace-nowrap">{formatWhen(row.flagged_at)}</td>
                      <td className="py-3.5 pr-2 text-right">
                        <button
                          type="button"
                          onClick={() => setUnflagTarget(row)}
                          className="px-3 py-1.5 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500 hover:text-white text-[10px] font-bold rounded-lg transition-colors cursor-pointer"
                        >
                          Unflag
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone cards */}
            <div className="md:hidden space-y-3">
              {rows.map((row) => (
                <div key={row.id} className={`rounded-xl border p-4 space-y-2 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <p className={`text-sm font-semibold break-all ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.email}</p>
                  <p className="text-xs text-slate-400 wrap-break-word">{row.reason || '—'}</p>
                  <p className="text-[10px] text-slate-500">{formatWhen(row.flagged_at)}</p>
                  <button
                    type="button"
                    onClick={() => setUnflagTarget(row)}
                    className="w-full px-3 py-2 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500 hover:text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                  >
                    Unflag
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        <div className={`flex items-center justify-between gap-3 pt-4 mt-4 border-t text-xs ${isDarkMode ? 'border-slate-800/40' : 'border-slate-200'}`}>
          <span className="text-slate-500">
            {isLoading ? 'Loading…' : totalCount === 0 ? 'No flagged emails' : `Page ${page + 1} of ${totalPages} · ${totalCount} flagged`}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0 || isLoading} className={pagerBtn}>Previous</button>
            <button type="button" onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1 || isLoading} className={pagerBtn}>Next</button>
          </div>
        </div>
      </div>

      {/* Unflag confirmation modal */}
      {unflagTarget && (
        <div className="fixed inset-0 z-60 overflow-y-auto bg-black/70 backdrop-blur-md">
          <div className="flex min-h-full items-center justify-center p-4" onClick={() => !isUnflagging && closeUnflagModal()}>
            <div
              className="relative w-full max-w-md rounded-3xl shadow-2xl bg-[#0B0F19] border border-slate-800 text-white p-6 sm:p-8 flex flex-col items-center text-center animate-fade-in"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={closeUnflagModal}
                disabled={isUnflagging}
                className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/60 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              <div className="w-20 h-20 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-6 relative">
                <svg className="w-9 h-9 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 119 0v3.75M3.75 21.75h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
                <span className="absolute inset-0 rounded-2xl border border-emerald-400/30 animate-ping opacity-40" />
              </div>

              <h2 className="text-2xl font-extrabold tracking-tight mb-2">Clear Flag</h2>
              <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-1">This will allow the following email to sign up again</p>
              <p className="text-emerald-400 font-semibold text-sm mb-6 break-all">{unflagTarget.email}</p>

              <div className="w-full border-t border-slate-800 mb-6" />

              {unflagTarget.reason && (
                <p className="text-xs text-slate-300 leading-relaxed text-left w-full mb-5 wrap-break-word">
                  <span className="text-slate-500">Originally flagged for: </span>{unflagTarget.reason}
                </p>
              )}

              <div className="w-full space-y-1.5 text-left mb-8">
                <label className="text-xs font-medium text-slate-300">Note (optional, saved in the audit log)</label>
                <textarea
                  value={unflagNote}
                  onChange={(e) => setUnflagNote(e.target.value)}
                  rows={2}
                  maxLength={500}
                  disabled={isUnflagging}
                  placeholder="e.g. Verified by phone, flagged in error..."
                  className="w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-emerald-500/80 transition-colors text-sm bg-[#161C2A] border-slate-800 text-white resize-none"
                />
              </div>

              <div className="w-full flex gap-3">
                <button
                  onClick={closeUnflagModal}
                  disabled={isUnflagging}
                  className="flex-1 py-3 rounded-xl border border-slate-800 hover:bg-slate-900 text-slate-300 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmUnflag}
                  disabled={isUnflagging}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-emerald-500/20 active:scale-95"
                >
                  {isUnflagging ? 'Clearing...' : 'Clear flag'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
