import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, formatCurrency } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import { getContainerBg } from '../lib/theme';
import { getDueDatesSince, buildMonthlyCompliance, toDueMonthKey, formatDueMonthLabel, type MonthCompliance } from '../lib/dues';
import Toast from './Toast';
import { useToast } from './useToast';

interface MemberDuesViewProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  permissionTier: string; // RBAC integration
}

interface AggregatedMemberRow {
  id: string;
  name: string;
  email: string;
  role: string;
  amountDueGhs: number;
  amountPaidGhs: number;
  status: 'Paid' | 'Partial' | 'Unpaid';
  lastPaymentDate: string;
  missedMonthsCount: number;
}

export default function MemberDuesView({ isDarkMode, activeCurrency, setActiveCurrency, permissionTier }: MemberDuesViewProps) {
  const [membersList, setMembersList] = useState<AggregatedMemberRow[]>([]);
  const [baseRequiredGhs, setBaseRequiredGhs] = useState<number>(200);
  const [isEditingConfig, setIsEditingConfig] = useState(false);
  const [newConfigAmount, setNewConfigAmount] = useState('');
  const [configUpdatedAt, setConfigUpdatedAt] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const { showToast, toastMessage, triggerToast } = useToast();

  // Per-member detail (used by both the "view months" modal and the pay
  // modal's due-month dropdown) is fetched on demand, filtered to one
  // user_id at a time — a small, targeted query instead of pulling
  // every member's ledger rows up front.
  const [viewingMember, setViewingMember] = useState<{ id: string; name: string; compliance: MonthCompliance[]; entriesByMonth: Record<string, LedgerEntryDetail[]> } | null>(null);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const containerBg = getContainerBg(isDarkMode);
  const inputBgStyle = `px-3 py-1.5 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;

  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedMemberCompliance, setSelectedMemberCompliance] = useState<MonthCompliance[] | null>(null);
  const [selectedDueMonth, setSelectedDueMonth] = useState('');
  const [payAmountGhs, setPayAmountGhs] = useState('');
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);

  interface LedgerEntryDetail {
    id: string;
    amount_paid_ghs: number;
    created_at: string;
    due_month: string | null;
  }

  // Targeted per-user fetch: only this one member's ledger rows, not
  // the whole table. Used by both the detail modal and the pay modal.
  // Now also returns individual entries grouped by month (not just the
  // aggregated sum), needed to let an Admin/Financial Analyst remove a
  // specific mis-entered payment rather than only seeing a lump total.
  const fetchMemberDuesDetail = async (userId: string): Promise<{ compliance: MonthCompliance[]; entriesByMonth: Record<string, LedgerEntryDetail[]> }> => {
    const { data: userPayments } = await supabase
      .from('member_dues_ledgers')
      .select('id, amount_paid_ghs, due_month, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    const paidByMonthKey: Record<string, number> = {};
    const entriesByMonth: Record<string, LedgerEntryDetail[]> = {};

    (userPayments || []).forEach(p => {
      const key = p.due_month || 'unassigned';
      if (p.due_month) {
        paidByMonthKey[p.due_month] = (paidByMonthKey[p.due_month] || 0) + Number(p.amount_paid_ghs);
      }
      if (!entriesByMonth[key]) entriesByMonth[key] = [];
      entriesByMonth[key].push({ id: p.id, amount_paid_ghs: Number(p.amount_paid_ghs), created_at: p.created_at, due_month: p.due_month });
    });

    return { compliance: buildMonthlyCompliance(paidByMonthKey, baseRequiredGhs), entriesByMonth };
  };

  useEffect(() => {
    const downloadFinancialDirectoryData = async () => {
      try {
        setIsLoading(true);
        setHasLoadError(false);
        const { data: configData } = await supabase.from('dues_configurations').select('*').limit(1);
        let activeBaseGhs = 200;
        if (configData && configData.length > 0) {
          activeBaseGhs = Number(configData[0].base_required_amount_ghs);
          setBaseRequiredGhs(activeBaseGhs);
          setNewConfigAmount(configData[0].base_required_amount_ghs.toString());
          setConfigUpdatedAt(configData[0].updated_at);
        }

        // Server-side aggregation (see Section F migration) — previously
        // this downloaded EVERY profile and EVERY row of
        // member_dues_ledgers into the browser just to compute each
        // member's own totals client-side, meaning any logged-in user's
        // browser (including General Members) received the entire
        // organization's raw payment history. The RPC now does that
        // computation server-side and returns only the summary.
        const { data: summary, error: summaryError } = await supabase.rpc('get_member_dues_summary');
        if (summaryError) throw summaryError;

        if (summary) {
          const processed: AggregatedMemberRow[] = summary.map((row: {
            id: string; name: string; email: string; role: string;
            amount_due_ghs: number; amount_paid_ghs: number; status: 'Paid' | 'Partial' | 'Unpaid';
            last_payment_date: string | null; missed_months_count: number;
          }) => ({
            id: row.id,
            name: row.name,
            email: row.email,
            role: row.role,
            amountDueGhs: Number(row.amount_due_ghs),
            amountPaidGhs: Number(row.amount_paid_ghs),
            status: row.status,
            lastPaymentDate: row.last_payment_date
              ? new Date(row.last_payment_date).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' })
              : '—',
            missedMonthsCount: row.missed_months_count,
          }));
          setMembersList(processed);
        }
      } catch (err) {
        console.error('Failed aggregating compliance dashboards data:', err);
        setHasLoadError(true);
        triggerToast('Could not load dues data. If this persists, confirm the 003_section_f_robustness.sql migration has been run.', 5000);
      } finally {
        setIsLoading(false);
      }
    };
    downloadFinancialDirectoryData();
  }, [refreshTrigger, triggerToast]);

  const handleUpdateDuesConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedValue = parseFloat(newConfigAmount);
    if (isNaN(parsedValue) || parsedValue <= 0) return;
    try {
      const { data: activeConfig } = await supabase.from('dues_configurations').select('id, updated_at').limit(1);
      if (activeConfig && activeConfig.length > 0) {
        // Compare-and-swap: only apply the update if updated_at still
        // matches what we loaded. If another admin changed it in the
        // meantime, .eq() on the stale timestamp matches zero rows —
        // Postgres accepts the update but no row changes, so we detect
        // that here and warn instead of silently overwriting them.
        if (activeConfig[0].updated_at !== configUpdatedAt) {
          alert('This value was changed by someone else since you loaded the page. Please refresh and try again.');
          setIsEditingConfig(false);
          setRefreshTrigger(prev => prev + 1);
          return;
        }

        const { data: updated, error } = await supabase
          .from('dues_configurations')
          .update({ base_required_amount_ghs: parsedValue, updated_at: new Date().toISOString() })
          .eq('id', activeConfig[0].id)
          .eq('updated_at', configUpdatedAt as string)
          .select();

        if (error) throw error;
        if (!updated || updated.length === 0) {
          alert('This value was changed by someone else at the same moment. Please refresh and try again.');
          setRefreshTrigger(prev => prev + 1);
          return;
        }

        setBaseRequiredGhs(parsedValue);
        setIsEditingConfig(false);
        setRefreshTrigger(prev => prev + 1);
      }
    } catch (err) {
      console.error('Failed modifying base workspace dues boundaries:', err);
    }
  };

  // Populate the due-month dropdown with the selected member's actual
  // outstanding (non-Paid) months, defaulting to the earliest one —
  // falls back to the full elapsed-months list if no member is picked
  // yet, or if somehow every month is already covered.
  const dueMonthOptions = selectedMemberCompliance
    ? selectedMemberCompliance.filter(mc => mc.status !== 'Paid')
    : getDueDatesSince().map(d => ({ monthKey: toDueMonthKey(d), label: formatDueMonthLabel(d), status: 'Missing' as const, paidGhs: 0, requiredGhs: baseRequiredGhs }));

  

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(payAmountGhs);
    if (!selectedUserId || isNaN(parsedAmount) || parsedAmount <= 0) return;
    try {
      setIsSubmittingPay(true);
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from('member_dues_ledgers').insert({
        user_id: selectedUserId,
        amount_paid_ghs: parsedAmount,
        due_month: selectedDueMonth || null,
        created_at: new Date().toISOString(),
        logged_by: user?.id || null,
      });
      if (error) throw error;
      setPayAmountGhs('');
      setSelectedDueMonth('');
      setShowPayModal(false);
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error('Failed processing membership ledger entry:', err);
      alert('Error inserting transaction token.');
    } finally {
      setIsSubmittingPay(false);
    }
  };

  // The actual fix this section was built for: previously there was no
  // way to remove a mis-entered dues payment at all — no DELETE policy
  // existed on member_dues_ledgers, and even with one, the UI only ever
  // showed aggregated monthly totals with nothing individually
  // clickable to delete. Gated to Admin/Financial Analyst in the UI,
  // matching the is_dues_admin() RLS policy that actually enforces it.
  const handleDeleteDuesEntry = async (entryId: string) => {
    const confirmed = window.confirm('Remove this dues payment entry? This cannot be undone.');
    if (!confirmed) return;

    try {
      setDeletingEntryId(entryId);
      const { error } = await supabase.from('member_dues_ledgers').delete().eq('id', entryId);
      if (error) throw error;

      triggerToast('Dues entry removed.');

      // Refresh both the open detail modal and the main summary table.
      if (viewingMember) {
        const { compliance, entriesByMonth } = await fetchMemberDuesDetail(viewingMember.id);
        setViewingMember({ ...viewingMember, compliance, entriesByMonth });
      }
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error('Failed to delete dues entry:', err);
      triggerToast('Failed to remove dues entry.');
    } finally {
      setDeletingEntryId(null);
    }
  };

  const formatCurrencyValue = (ghsAmount: number) => formatCurrency(ghsAmount, activeCurrency);

  const totalExpectedPoolGhs = membersList.reduce((acc, m) => acc + m.amountDueGhs, 0);
  const totalCollectedPoolGhs = membersList.reduce((acc, m) => acc + m.amountPaidGhs, 0);
  const totalOutstandingPoolGhs = totalExpectedPoolGhs - totalCollectedPoolGhs;
  const filteredMembers = membersList.filter(m => m.name.toLowerCase().includes(searchFilter.toLowerCase()) || m.email.toLowerCase().includes(searchFilter.toLowerCase()));

  if (isLoading) return <div className="text-center py-12 text-xs text-slate-500">Recalculating institutional member compliance grids...</div>;

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Member Dues Tracking</h2>
          <p className="text-xs text-slate-400 mt-0.5">Reconcile subscription contributions, monitor outstanding balances, and update payment metrics.</p>
        </div>
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start xl:self-center" />
      </div>

      {/* RBAC: Only Admin or Finance Officer can see Config */}
      {permissionTier !== 'General Member' && (
        <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${containerBg}`}>
          <div>
            <span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Base Monthly Standard Assessment Requirement</span>
            <span className={`text-xs font-semibold ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>Current Base Dues Standard: <span className="text-indigo-400 font-bold">{formatCurrencyValue(baseRequiredGhs)} / month</span></span>
          </div>
          {isEditingConfig ? (
            <form onSubmit={handleUpdateDuesConfig} className="flex gap-2 items-center">
              <input type="number" value={newConfigAmount} onChange={(e) => setNewConfigAmount(e.target.value)} className={inputBgStyle} style={{ width: '80px' }} required />
              <button type="submit" className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-lg cursor-pointer">Save</button>
              <button type="button" onClick={() => setIsEditingConfig(false)} className="px-3 py-1.5 bg-slate-800 text-slate-400 text-[10px] font-bold rounded-lg cursor-pointer">Cancel</button>
            </form>
          ) : (
            <button onClick={() => setIsEditingConfig(true)} className="px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-[10px] font-bold rounded-lg transition-colors cursor-pointer">⚙ Adjust Base Dues</button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Total Collected</p>
          <p className={`text-2xl font-bold mt-2 tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrencyValue(totalCollectedPoolGhs)}</p>
        </div>
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Outstanding Balances</p>
          <p className={`text-2xl font-bold mt-2 tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrencyValue(totalOutstandingPoolGhs)}</p>
        </div>
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Total Expected Pool</p>
          <p className={`text-2xl font-bold mt-2 tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrencyValue(totalExpectedPoolGhs)}</p>
        </div>
      </div>

      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
          <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Dues Compliance Records</h3>
          <div className="flex gap-2 w-full sm:w-auto">
            <input type="text" placeholder="Search member by name or email..." value={searchFilter} onChange={(e) => setSearchFilter(e.target.value)} className={inputBgStyle} style={{ width: '100%', maxWidth: '260px', minWidth: 0 }} />

            {/* RBAC: Only Admin or Financial Analyst can log payments */}
            {(permissionTier === 'Admin' || permissionTier === 'Financial Analyst') && (
            <button type="button" onClick={() => setShowPayModal(true)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-lg cursor-pointer whitespace-nowrap shrink-0">+ Log Payment</button>
)}

          </div>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <th className="pb-3 pl-2">Member</th>
                <th className="pb-3">Required Due</th>
                <th className="pb-3">Amount Paid</th>
                <th className="pb-3">Status</th>
                <th className="pb-3 pr-2 text-right">Months</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
              {filteredMembers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    {hasLoadError ? 'Could not load member dues data — see the notice above, or try refreshing.' : 'No members found.'}
                  </td>
                </tr>
              )}
              {filteredMembers.map((member) => {
                return (
                  <tr key={member.id} className="hover:bg-slate-500/5 transition-colors">
                    <td className="py-3.5 pl-2">
                      <div className={`font-semibold text-xs ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{member.name}</div>
                      <div className="text-[10px] text-slate-400">{member.email}</div>
                    </td>
                    <td className={`py-3.5 font-medium text-xs ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{formatCurrencyValue(member.amountDueGhs)}</td>
                    <td className={`py-3.5 font-bold text-xs ${member.status === 'Paid' ? 'text-emerald-500' : member.status === 'Partial' ? 'text-amber-500' : 'text-slate-500'}`}>{formatCurrencyValue(member.amountPaidGhs)}</td>
                    <td className="py-3.5">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${member.status === 'Paid' && 'bg-emerald-500/10 text-emerald-500'} ${member.status === 'Partial' && 'bg-amber-500/10 text-amber-500'} ${member.status === 'Unpaid' && 'bg-rose-500/10 text-rose-500'}`}>{member.status}</span>
                    </td>
                    <td className="py-3.5 pr-2 text-right">
                      <button
                        type="button"
                        disabled={isLoadingDetail}
                        onClick={async () => {
                          setIsLoadingDetail(true);
                          const { compliance, entriesByMonth } = await fetchMemberDuesDetail(member.id);
                          setViewingMember({ id: member.id, name: member.name, compliance, entriesByMonth });
                          setIsLoadingDetail(false);
                        }}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-lg cursor-pointer transition-colors disabled:opacity-50 ${member.missedMonthsCount > 0 ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20' : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'}`}
                      >
                        {member.missedMonthsCount > 0 ? `${member.missedMonthsCount} missed` : 'All caught up'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {/* Phone cards: the table above is hidden below the md breakpoint, so
            member rows (and the months breakdown) used to vanish on phones. */}
        <div className="md:hidden space-y-3">
          {filteredMembers.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">
              {hasLoadError ? 'Could not load member dues data — see the notice above, or try refreshing.' : 'No members found.'}
            </p>
          )}
          {filteredMembers.map((member) => (
            <div key={member.id} className={`rounded-xl border p-4 space-y-3 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className={`font-semibold text-xs wrap-break-word ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{member.name}</div>
                  <div className="text-[10px] text-slate-400 break-all">{member.email}</div>
                </div>
                <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${member.status === 'Paid' ? 'bg-emerald-500/10 text-emerald-500' : member.status === 'Partial' ? 'bg-amber-500/10 text-amber-500' : 'bg-rose-500/10 text-rose-500'}`}>{member.status}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div>
                  <p className="text-slate-500">Required due</p>
                  <p className={`font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{formatCurrencyValue(member.amountDueGhs)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Amount paid</p>
                  <p className={`font-bold ${member.status === 'Paid' ? 'text-emerald-500' : member.status === 'Partial' ? 'text-amber-500' : 'text-slate-500'}`}>{formatCurrencyValue(member.amountPaidGhs)}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isLoadingDetail}
                onClick={async () => {
                  setIsLoadingDetail(true);
                  try {
                    const { compliance, entriesByMonth } = await fetchMemberDuesDetail(member.id);
                    setViewingMember({ id: member.id, name: member.name, compliance, entriesByMonth });
                  } finally {
                    setIsLoadingDetail(false);
                  }
                }}
                className={`w-full text-[11px] font-bold px-3 py-2 rounded-lg cursor-pointer transition-colors disabled:opacity-50 ${member.missedMonthsCount > 0 ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20' : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'}`}
              >
                {member.missedMonthsCount > 0 ? `${member.missedMonthsCount} missed · view months` : 'All caught up · view months'}
              </button>
            </div>
          ))}
        </div>

      </div>

      {/* Per-member month-by-month breakdown modal */}
      {viewingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setViewingMember(null)}>
          <div className={`w-full max-w-md max-h-[80vh] overflow-y-auto p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
            <div>
              <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Monthly Compliance</h3>
              <p className={`text-sm font-bold mt-1 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{viewingMember.name}</p>
            </div>
            <div className="space-y-2.5">
              {viewingMember.compliance.map((mc) => {
                const entries = viewingMember.entriesByMonth[mc.monthKey] || [];
                return (
                  <div key={mc.monthKey} className={`rounded-lg overflow-hidden ${isDarkMode ? 'bg-[#161C2A]' : 'bg-slate-50'}`}>
                    <div className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>{mc.label}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">{formatCurrencyValue(mc.paidGhs)} / {formatCurrencyValue(mc.requiredGhs)}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${mc.status === 'Paid' ? 'bg-emerald-500/10 text-emerald-500' : mc.status === 'Partial' ? 'bg-amber-500/10 text-amber-500' : 'bg-rose-500/10 text-rose-500'}`}>{mc.status}</span>
                      </div>
                    </div>
                    {/* Individual payment entries within this month — this is
                        what makes the payments actually removable, rather
                        than only showing the aggregated monthly total. */}
                    {entries.length > 0 && (permissionTier === 'Admin' || permissionTier === 'Financial Analyst') && (
                      <div className="px-3 pb-2 space-y-1 border-t border-black/10">
                        {entries.map((entry) => (
                          <div key={entry.id} className="flex items-center justify-between pt-1.5 text-[10px]">
                            <span className="text-slate-500">
                              {formatCurrencyValue(entry.amount_paid_ghs)} · {new Date(entry.created_at).toLocaleDateString(undefined, { month: 'short', day: '2-digit' })}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteDuesEntry(entry.id)}
                              disabled={deletingEntryId === entry.id}
                              className="text-rose-400 hover:text-rose-300 font-bold cursor-pointer disabled:opacity-50"
                            >
                              {deletingEntryId === entry.id ? 'Removing...' : 'Remove'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {viewingMember.compliance.length === 0 && (
                <p className="text-xs text-slate-500 text-center py-4">No due months have elapsed yet.</p>
              )}

              {/* Legacy payments logged before due_month tracking existed
                  (Section E) — still shown and removable, just not tied
                  to a specific month. */}
              {viewingMember.entriesByMonth['unassigned']?.length > 0 && (
                <div className={`rounded-lg overflow-hidden ${isDarkMode ? 'bg-[#161C2A]' : 'bg-slate-50'}`}>
                  <div className="px-3 py-2 text-xs text-slate-400 font-semibold border-b border-black/10">Uncategorized Legacy Payments</div>
                  {(permissionTier === 'Admin' || permissionTier === 'Financial Analyst') && (
                    <div className="px-3 py-2 space-y-1">
                      {viewingMember.entriesByMonth['unassigned'].map((entry) => (
                        <div key={entry.id} className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-500">
                            {formatCurrencyValue(entry.amount_paid_ghs)} · {new Date(entry.created_at).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' })}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteDuesEntry(entry.id)}
                            disabled={deletingEntryId === entry.id}
                            className="text-rose-400 hover:text-rose-300 font-bold cursor-pointer disabled:opacity-50"
                          >
                            {deletingEntryId === entry.id ? 'Removing...' : 'Remove'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <button type="button" onClick={() => setViewingMember(null)} className={`w-full py-2 rounded-xl text-xs font-semibold cursor-pointer ${isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}>Close</button>
          </div>
        </div>
      )}

      {showPayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowPayModal(false)}>
          <form onSubmit={handleRecordPayment} className={`w-full max-w-sm p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
            <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Log Dues Contribution</h3>
            <div className="space-y-3">
              <select 
                value={selectedUserId} 
                onChange={async (e) => {
                  const newUserId = e.target.value;
                  setSelectedUserId(newUserId);

                  if (!newUserId) {
                    setSelectedMemberCompliance(null);
                    setSelectedDueMonth('');
                    return;
                  }

                  // 1. Fetch data directly tied to the user's action
                  const { compliance } = await fetchMemberDuesDetail(newUserId);
                  setSelectedMemberCompliance(compliance);

                  // 2. Compute dependent state synchronously after the fetch
                  const newDueMonthOptions = compliance.filter(mc => mc.status !== 'Paid');
                  if (newDueMonthOptions.length > 0) {
                    setSelectedDueMonth(newDueMonthOptions[0].monthKey);
                  } else {
                    setSelectedDueMonth('');
                  }
                }} 
                className={`${inputBgStyle} w-full py-2`} 
                required
              >
                <option value="">Select Target Member...</option>
                {membersList.map(m => <option key={m.id} value={m.id}>{m.name} (@{m.email})</option>)}
              </select>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Which month is this covering?</label>
                <select value={selectedDueMonth} onChange={e => setSelectedDueMonth(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                  {dueMonthOptions.map(opt => <option key={opt.monthKey} value={opt.monthKey}>{opt.label}{opt.status === 'Partial' ? ' (partially paid)' : ''}</option>)}
                </select>
              </div>
              <input type="number" step="any" placeholder="Amount Paid in GHS" value={payAmountGhs} onChange={e => setPayAmountGhs(e.target.value)} className={`${inputBgStyle} w-full py-2`} required />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPayModal(false)} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-[10px] ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
              <button type="submit" disabled={isSubmittingPay} className="px-4 py-1.5 bg-emerald-600 text-white text-[10px] font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isSubmittingPay ? 'Saving...' : 'Confirm Transaction'}</button>
            </div>
          </form>
        </div>
      )}
      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
