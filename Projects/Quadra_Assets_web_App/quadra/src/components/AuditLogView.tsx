import { useState, useEffect, Fragment } from 'react';
import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';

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
  portfolio_logged: 'Portfolio Logged',
  document_uploaded: 'Document Uploaded',
  ledger_updated: 'Ledger Updated',
  member_rejected: 'Member Rejected',
};

export default function AuditLogView({ isDarkMode }: AuditLogViewProps) {
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [actionFilter, setActionFilter] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const containerBg = getContainerBg(isDarkMode);
  const inputBgStyle = `px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden transition-colors ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`;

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
        if (searchFilter.trim()) {
          query = query.or(`actor_name.ilike.%${searchFilter.trim()}%,target_description.ilike.%${searchFilter.trim()}%`);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        setRows(data || []);
        setTotalCount(count || 0);
      } catch (err) {
        console.error('Failed loading audit log:', err);
      } finally {
        setIsLoading(false);
      }
    };
    loadAuditLog();
  }, [page, actionFilter, searchFilter]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div>
        <h2 className={`text-xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Audit Log</h2>
        <p className="text-xs text-slate-400 mt-0.5">A complete, read-only compliance trail of sensitive actions across the workspace.</p>
      </div>

      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
          <div className="flex gap-2 w-full sm:w-auto">
            <input type="text" placeholder="Search actor or target..." value={searchFilter} onChange={(e) => { setSearchFilter(e.target.value); setPage(0); }} className={inputBgStyle} style={{ minWidth: '200px' }} />
            <select value={actionFilter} onChange={(e) => { setActionFilter(e.target.value); setPage(0); }} className={inputBgStyle}>
              <option value="">All actions</option>
              {Object.entries(ACTION_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        {isLoading ? (
          <p className="text-xs text-slate-500 text-center py-8">Loading audit trail...</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-8">No audit entries found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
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
                      <td className="py-3 pl-2 text-[11px] text-slate-400">{new Date(row.created_at).toLocaleString(undefined, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                      <td className={`py-3 text-xs font-medium ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.actor_name || 'System'}</td>
                      <td className="py-3">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${isDarkMode ? 'bg-[#161C2A] text-slate-300 border border-slate-800' : 'bg-slate-100 text-slate-700 border border-slate-200'}`}>
                          {ACTION_LABELS[row.action] || row.action}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-slate-400 truncate max-w-50">{row.target_description || '—'}</td>
                      <td className="py-3 pr-2 text-right">
                        {row.details && (
                          <button
                            type="button"
                            onClick={() => setExpandedId(expandedId === row.id ? null : row.id)}
                            className="text-[10px] font-semibold text-indigo-400 hover:underline cursor-pointer"
                          >
                            {expandedId === row.id ? 'Hide' : 'View'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {expandedId === row.id && row.details && (
                      <tr>
                        <td colSpan={5} className={`px-2 pb-3 ${isDarkMode ? 'bg-[#0B0F19]' : 'bg-slate-50'}`}>
                          <pre className={`text-[10px] p-3 rounded-lg overflow-x-auto ${isDarkMode ? 'bg-[#161C2A] text-slate-300' : 'bg-white text-slate-700 border border-slate-200'}`}>
                            {JSON.stringify(row.details, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-800/40 text-xs">
          <span className="text-slate-500">
            {totalCount === 0 ? 'No entries' : `Page ${page + 1} of ${totalPages} · ${totalCount} entries`}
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
