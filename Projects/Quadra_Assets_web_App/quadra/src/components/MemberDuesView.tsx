import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, formatCurrency } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import ViewSkeleton from './ViewSkeleton';
import { getContainerBg } from '../lib/theme';
import {
  PLATFORM_LAUNCH_MONTH_KEY,
  addMonthsToKey,
  currentMonthKey,
  formatDateKey,
  formatMonthKey,
  latestDueMonthKey,
  monthKeysBetween,
} from '../lib/dues';
import AdjustMonthsModal from './AdjustMonthsModal';
import Toast from './Toast';
import { useToast } from './useToast';

interface MemberDuesViewProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  permissionTier: string; // RBAC integration
}

type DuesStatus = 'Paid' | 'Partial' | 'Unpaid' | 'Not started';

interface AggregatedMemberRow {
  id: string;
  name: string;
  email: string;
  role: string;
  amountDueGhs: number;
  amountPaidGhs: number;
  status: DuesStatus;
  lastPaymentDate: string;
  missedMonthsCount: number;
  duesStartMonth: string | null;
  creditGhs: number;
  outstandingGhs: number;
  /** Part of outstandingGhs that may be paid later, by topUpPayBy. */
  topUpLeftGhs: number;
  topUpPayBy: string | null;
}

interface SummaryRpcRow {
  id: string;
  name: string;
  email: string;
  role: string;
  amount_due_ghs: number;
  amount_paid_ghs: number;
  status: DuesStatus;
  last_payment_date: string | null;
  missed_months_count: number;
  dues_start_month: string | null;
  credit_ghs: number;
  outstanding_ghs: number;
  top_up_left_ghs?: number;
  top_up_pay_by?: string | null;
}

interface BreakdownMonth {
  month: string;
  required: number;
  allocated: number;
  /** Set when this month is part of a member's top-up. */
  top_up_pay_by?: string | null;
  status: 'Paid' | 'Partial' | 'Missing' | 'Cleared';
}

interface BreakdownPayment {
  id: string;
  amount: number;
  payment_month: string | null;
  created_at: string;
  logged_by_name: string | null;
  covers: { month: string; amount: number }[];
  credit: number;
}

interface Breakdown {
  start_month: string | null;
  total_paid: number;
  total_required: number;
  applied: number;
  outstanding: number;
  credit: number;
  months: BreakdownMonth[];
  payments: BreakdownPayment[];
}

interface RatePoint {
  id: string;
  effective_from: string;
  amount_ghs: number;
}

interface PaymentPreview {
  months: { month: string; required: number; already: number; covered: number; top_up_pay_by?: string | null }[];
  covered_total: number;
  credit: number;
}

export default function MemberDuesView({ isDarkMode, activeCurrency, setActiveCurrency, permissionTier }: MemberDuesViewProps) {
  const [membersList, setMembersList] = useState<AggregatedMemberRow[]>([]);
  const [rates, setRates] = useState<RatePoint[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const { showToast, toastMessage, triggerToast } = useToast();

  const isAdmin = permissionTier === 'Admin';
  const canLogPayments = permissionTier === 'Admin' || permissionTier === 'Financial Analyst';
  const isStaff = permissionTier !== 'General Member';

  // Month-by-month view of one member (opened from the Months button).
  const [viewingMember, setViewingMember] = useState<{ id: string; name: string } | null>(null);
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  // Correcting a payment that was recorded wrongly
  const [editingPayment, setEditingPayment] = useState<BreakdownPayment | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editMonth, setEditMonth] = useState('');
  const [editReason, setEditReason] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Collected total for the whole group, including former members (staff only)
  const [groupTotals, setGroupTotals] = useState<{ expected: number; collected: number; outstanding: number; credit: number } | null>(null);

  // Log-payment modal
  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [payMonth, setPayMonth] = useState(currentMonthKey());
  const [payAmountGhs, setPayAmountGhs] = useState('');
  const [preview, setPreview] = useState<PaymentPreview | null>(null);
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);

  // Clearing past months or turning them into a top-up (Admin only)
  const [showAdjustModal, setShowAdjustModal] = useState(false);

  // Monthly-amount (rate) panel
  const [isEditingRate, setIsEditingRate] = useState(false);
  const [rateAmount, setRateAmount] = useState('');
  const [rateFrom, setRateFrom] = useState(addMonthsToKey(currentMonthKey(), 1));
  const [isSavingRate, setIsSavingRate] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);

  const containerBg = getContainerBg(isDarkMode);
  const inputBgStyle = `px-3 py-1.5 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const bodyText = isDarkMode ? 'text-slate-300' : 'text-slate-700';
  const rowBg = isDarkMode ? 'bg-raised' : 'bg-slate-50';

  const todayKey = currentMonthKey();
  const dueKey = latestDueMonthKey();
  const launchKey = rates.length > 0 ? rates[0].effective_from : PLATFORM_LAUNCH_MONTH_KEY;

  // The amount in force this calendar month (the latest change that has started).
  const rateInForce = [...rates].filter(r => r.effective_from <= todayKey).pop();
  const currentRateGhs = rateInForce ? Number(rateInForce.amount_ghs) : 200;

  const formatCurrencyValue = (ghsAmount: number) => formatCurrency(ghsAmount, activeCurrency);
  const formatGhs = (ghsAmount: number) => formatCurrency(ghsAmount, 'GHS');

  useEffect(() => {
    const loadDues = async () => {
      try {
        setIsLoading(true);
        setHasLoadError(false);

        if (isStaff) {
          const { data: rateRows } = await supabase
            .from('dues_rate_history')
            .select('id, effective_from, amount_ghs')
            .order('effective_from', { ascending: true });
          if (rateRows) setRates(rateRows as RatePoint[]);

          const { data: totalsData, error: totalsError } = await supabase.rpc('get_dues_totals');
          if (totalsError) throw totalsError;
          const totals = Array.isArray(totalsData) ? totalsData[0] : totalsData;
          setGroupTotals(totals ? {
            expected: Number(totals.expected_ghs),
            collected: Number(totals.collected_ghs),
            outstanding: Number(totals.outstanding_ghs),
            credit: Number(totals.credit_ghs),
          } : null);
        }

        // Server-side calculation: what each member owes, has paid, any
        // credit, and how many months are still open. Only Active members
        // owe dues, and only from their own dues start month.
        const { data: summary, error: summaryError } = await supabase.rpc('get_member_dues_summary');
        if (summaryError) throw summaryError;

        if (summary) {
          const processed: AggregatedMemberRow[] = (summary as SummaryRpcRow[]).map((row) => ({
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
            duesStartMonth: row.dues_start_month,
            creditGhs: Number(row.credit_ghs),
            outstandingGhs: Number(row.outstanding_ghs),
            topUpLeftGhs: Number(row.top_up_left_ghs ?? 0),
            topUpPayBy: row.top_up_pay_by ?? null,
          }));
          setMembersList(processed);
        }
      } catch (err) {
        console.error('Failed aggregating compliance dashboards data:', err);
        setHasLoadError(true);
        triggerToast('Could not load dues data. If this persists, confirm the dues database migrations (04 and 05) have been run.', 5000);
      } finally {
        setIsLoading(false);
      }
    };
    loadDues();
  }, [refreshTrigger, triggerToast, isStaff]);

  // Live "what will this payment cover?" preview. It asks the database, which
  // uses the exact same maths as the real thing, so it can't disagree.
  useEffect(() => {
    const amount = parseFloat(payAmountGhs);
    if (!showPayModal || !selectedUserId || isNaN(amount) || amount <= 0) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('preview_dues_payment', { p_user: selectedUserId, p_amount: amount });
      if (!cancelled) setPreview(error ? null : (data as PaymentPreview | null));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showPayModal, selectedUserId, payAmountGhs]);

  const parsedPayAmount = parseFloat(payAmountGhs);
  const visiblePreview = selectedUserId && !isNaN(parsedPayAmount) && parsedPayAmount > 0 ? preview : null;

  const loadBreakdown = async (memberId: string): Promise<Breakdown | null> => {
    const { data, error } = await supabase.rpc('get_member_dues_breakdown', { p_user: memberId });
    if (error) {
      console.error('Failed loading dues breakdown:', error);
      triggerToast('Could not load this member\'s months.', 4000);
      return null;
    }
    return data as Breakdown | null;
  };

  const openBreakdown = async (member: AggregatedMemberRow) => {
    setViewingMember({ id: member.id, name: member.name });
    setBreakdown(null);
    setIsLoadingDetail(true);
    try {
      setBreakdown(await loadBreakdown(member.id));
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const closePayModal = () => {
    setShowPayModal(false);
    setSelectedUserId('');
    setPayAmountGhs('');
    setPreview(null);
    setPayMonth(currentMonthKey());
  };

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
        // The month the payment was made. It labels the entry; it does not
        // decide which months the money covers (monthly dues oldest first, then
        // any top-up).
        due_month: payMonth || null,
        created_at: new Date().toISOString(),
        logged_by: user?.id || null,
      });
      if (error) throw error;
      closePayModal();
      triggerToast('Payment logged.');
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error('Failed processing membership ledger entry:', err);
      triggerToast('Could not log this payment. Please try again.', 4000);
    } finally {
      setIsSubmittingPay(false);
    }
  };

  const handleDeleteDuesEntry = async (payment: BreakdownPayment) => {
    const reopened = payment.covers.map(c => formatMonthKey(c.month)).join(', ');
    const confirmed = window.confirm(
      `Remove this ${formatGhs(payment.amount)} payment?\n\n` +
      (reopened ? `These months will be reopened: ${reopened}.\n\n` : '') +
      'This cannot be undone.'
    );
    if (!confirmed) return;

    try {
      setDeletingEntryId(payment.id);
      const { error } = await supabase.from('member_dues_ledgers').delete().eq('id', payment.id);
      if (error) throw error;

      triggerToast('Payment removed.');
      if (viewingMember) setBreakdown(await loadBreakdown(viewingMember.id));
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error('Failed to delete dues entry:', err);
      triggerToast('Failed to remove this payment.');
    } finally {
      setDeletingEntryId(null);
    }
  };

  const openEditPayment = (payment: BreakdownPayment) => {
    setEditingPayment(payment);
    setEditAmount(String(payment.amount));
    setEditMonth(payment.payment_month ?? '');
    setEditReason('');
  };

  // The database recalculates balances, months covered and totals from the
  // corrected payment, so reloading is all that is needed here.
  const handleCorrectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(editAmount);
    if (!editingPayment || isNaN(amount) || amount <= 0) return;
    try {
      setIsSavingEdit(true);
      const { error } = await supabase.rpc('correct_dues_payment', {
        p_id: editingPayment.id,
        p_amount: amount,
        p_due_month: editMonth || null,
        p_reason: editReason,
      });
      if (error) throw error;
      setEditingPayment(null);
      triggerToast('Payment corrected.');
      if (viewingMember) setBreakdown(await loadBreakdown(viewingMember.id));
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error('Failed to correct dues entry:', err);
      triggerToast((err as { message?: string })?.message || 'Could not correct this payment.', 4000);
    } finally {
      setIsSavingEdit(false);
    }
  };

  // ---- Monthly amount (rate) changes -----------------------------------
  const openRateForm = () => {
    setRateAmount(String(currentRateGhs));
    setRateFrom(addMonthsToKey(todayKey, 1));
    setRateError(null);
    setIsEditingRate(true);
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(rateAmount);
    if (isNaN(amount) || amount <= 0) {
      setRateError('Enter an amount greater than zero.');
      return;
    }
    try {
      setIsSavingRate(true);
      setRateError(null);
      const { error } = await supabase.rpc('set_dues_rate', { p_amount: amount, p_effective_from: rateFrom });
      if (error) throw error;
      setIsEditingRate(false);
      triggerToast(`Monthly dues set to ${formatGhs(amount)} from ${formatMonthKey(rateFrom, 'long')}.`);
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      const message = err instanceof Error ? err.message : (err as { message?: string })?.message;
      setRateError(message || 'Could not save this change.');
    } finally {
      setIsSavingRate(false);
    }
  };

  const handleRemoveRate = async (rate: RatePoint) => {
    const confirmed = window.confirm(`Remove the scheduled change to ${formatGhs(Number(rate.amount_ghs))} from ${formatMonthKey(rate.effective_from, 'long')}?`);
    if (!confirmed) return;
    const { error } = await supabase.rpc('remove_dues_rate', { p_id: rate.id });
    if (error) {
      triggerToast(error.message || 'Could not remove this change.', 4000);
      return;
    }
    triggerToast('Scheduled change removed.');
    setRefreshTrigger(prev => prev + 1);
  };

  // ---- Totals ----------------------------------------------------------
  // Outstanding is the sum of each member's own shortfall, so one member's
  // advance credit can never hide another member's arrears.
  // Staff use the group's totals from the database. A General Member's list
  // holds only their own row, so their own figures are added up instead.
  const totalExpectedPoolGhs = groupTotals?.expected ?? membersList.reduce((acc, m) => acc + m.amountDueGhs, 0);
  const totalCollectedPoolGhs = groupTotals?.collected ?? membersList.reduce((acc, m) => acc + m.amountPaidGhs, 0);
  const totalOutstandingPoolGhs = groupTotals?.outstanding ?? membersList.reduce((acc, m) => acc + m.outstandingGhs, 0);
  const totalCreditGhs = groupTotals?.credit ?? membersList.reduce((acc, m) => acc + m.creditGhs, 0);
  // Only the finance team's list holds everyone, so only they get the group figure.
  const totalTopUpLeftGhs = canLogPayments || !isStaff ? membersList.reduce((acc, m) => acc + m.topUpLeftGhs, 0) : 0;
  const filteredMembers = membersList.filter(m =>
    m.name.toLowerCase().includes(searchFilter.toLowerCase()) || m.email.toLowerCase().includes(searchFilter.toLowerCase())
  );

  /** Monthly dues are up to date and only the top-up is left. */
  const onlyTopUpLeft = (m: AggregatedMemberRow) => m.topUpLeftGhs > 0 && m.missedMonthsCount === 0;

  const topUpText = (m: AggregatedMemberRow) =>
    `Top-up: ${formatCurrencyValue(m.topUpLeftGhs)} left${m.topUpPayBy ? `, by ${formatDateKey(m.topUpPayBy)}` : ''}`;

  const statusBadgeClass = (status: DuesStatus) =>
    status === 'Paid' ? 'bg-emerald-500/10 text-emerald-500'
    : status === 'Partial' ? 'bg-amber-500/10 text-amber-500'
    : status === 'Not started' ? 'bg-slate-500/10 text-slate-400'
    : 'bg-rose-500/10 text-rose-500';

  const statusLabel = (m: AggregatedMemberRow) =>
    m.status === 'Not started'
      ? (m.duesStartMonth ? `Starts ${formatMonthKey(m.duesStartMonth)}` : 'Not started')
      : onlyTopUpLeft(m) ? 'Top-up left' : m.status;

  const paidTextClass = (m: AggregatedMemberRow) =>
    m.status === 'Paid' ? 'text-emerald-500' : m.status === 'Partial' ? 'text-amber-500' : 'text-slate-500';

  const monthsButtonLabel = (m: AggregatedMemberRow) =>
    m.status === 'Not started' ? 'No dues yet' : m.missedMonthsCount > 0 ? `${m.missedMonthsCount} missed` : onlyTopUpLeft(m) ? 'Monthly dues paid' : 'All caught up';

  const monthsButtonClass = (m: AggregatedMemberRow) =>
    m.status === 'Not started'
      ? 'bg-slate-500/10 text-slate-400 hover:bg-slate-500/20'
      : m.missedMonthsCount > 0
        ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
        : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20';

  /** "Jan 2026, Feb 2026, May 2026 (GH₵100)" for what a payment covers. */
  const describeCovers = (payment: BreakdownPayment, months: BreakdownMonth[]) => {
    const requiredByMonth = new Map(months.map(m => [m.month, m.required]));
    const parts = payment.covers.map(c => {
      const required = requiredByMonth.get(c.month) ?? c.amount;
      return c.amount >= required ? formatMonthKey(c.month) : `${formatMonthKey(c.month)} (${formatGhs(c.amount)})`;
    });
    if (payment.credit > 0) parts.push(`${formatGhs(payment.credit)} advance credit`);
    return parts.length > 0 ? parts.join(', ') : 'No months yet';
  };

  if (isLoading && membersList.length === 0) {
    return <ViewSkeleton label="Loading dues" />;
  }

  const rateChangeIsAlreadyDue = rateFrom <= dueKey;
  const rateMonthOptions = monthKeysBetween(launchKey, addMonthsToKey(todayKey, 12));
  const payMonthOptions = monthKeysBetween(launchKey, todayKey);

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Member dues</h2>
          <p className="text-sm text-soft mt-1">Who has paid, who still owes, and what the monthly amount is.</p>
        </div>
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start xl:self-center" />
      </div>

      {/* Monthly amount. Staff can see it; only an Admin can change it, and a
          change applies only from the month chosen, never to past months. */}
      {isStaff && (
        <div className={`p-4 rounded-xl border space-y-3 ${containerBg}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-slate-400 block text-2xs font-bold">Monthly amount</span>
              <span className={`text-xs font-semibold ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>Currently: <span className="text-indigo-400 font-bold">{formatCurrencyValue(currentRateGhs)} / month</span></span>
            </div>
            {isAdmin && !isEditingRate && (
              <div className="flex flex-wrap gap-2 self-start sm:self-center">
                <button type="button" onClick={() => setShowAdjustModal(true)} className="px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-2xs font-bold rounded-lg transition-colors cursor-pointer">Adjust past months</button>
                <button type="button" onClick={openRateForm} className="px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-2xs font-bold rounded-lg transition-colors cursor-pointer">Change amount</button>
              </div>
            )}
          </div>

          {isAdmin && isEditingRate && (
            <form onSubmit={handleSaveRate} className="space-y-3 pt-1">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="space-y-1">
                  <label className="text-2xs font-semibold text-slate-400">New amount (GHS)</label>
                  <input type="number" step="any" value={rateAmount} onChange={(e) => setRateAmount(e.target.value)} className={`${inputBgStyle} w-full sm:w-32`} required />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-semibold text-slate-400">Applies from</label>
                  <select value={rateFrom} onChange={(e) => setRateFrom(e.target.value)} className={`${inputBgStyle} w-full sm:w-44`}>
                    {rateMonthOptions.map(key => <option key={key} value={key}>{formatMonthKey(key, 'long')}</option>)}
                  </select>
                </div>
              </div>
              <p className="text-2xs text-slate-500">Months before the one you choose keep their current amount. Choosing a month that already has an amount corrects it.</p>
              {rateChangeIsAlreadyDue && (
                <p className="text-2xs text-amber-400">
                  {formatMonthKey(rateFrom, 'long')} has already fallen due. Saving will change what is owed for months already due, and may change who shows as paid.
                </p>
              )}
              {rateError && <p className="text-2xs text-rose-400">{rateError}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={isSavingRate} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-2xs font-bold rounded-lg cursor-pointer">{isSavingRate ? 'Saving...' : 'Save'}</button>
                <button type="button" onClick={() => setIsEditingRate(false)} className={`px-3 py-1.5 text-2xs font-bold rounded-lg cursor-pointer ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
              </div>
            </form>
          )}

          {rates.length > 1 && (
            <div className={`pt-3 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
              <span className="text-slate-400 block text-2xs font-bold mb-1.5">Amount history</span>
              <div className="flex flex-wrap gap-2">
                {rates.map((rate) => {
                  const isFuture = rate.effective_from > todayKey;
                  return (
                    <span key={rate.id} className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-2xs font-medium ${rowBg} ${bodyText}`}>
                      {formatMonthKey(rate.effective_from)} · {formatCurrencyValue(Number(rate.amount_ghs))}
                      {isFuture && <span className="text-amber-500 font-semibold">scheduled</span>}
                      {isAdmin && isFuture && (
                        <button type="button" onClick={() => handleRemoveRate(rate)} className="text-rose-400 hover:text-rose-300 font-bold cursor-pointer">Remove</button>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Collected</p>
          <p className={`font-display text-2xl font-bold mt-2 tracking-tight ${strongText}`}>{formatCurrencyValue(totalCollectedPoolGhs)}</p>
          {totalCreditGhs > 0 && <p className="text-2xs text-emerald-500 mt-1">Includes {formatCurrencyValue(totalCreditGhs)} paid in advance</p>}
        </div>
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Outstanding</p>
          <p className={`font-display text-2xl font-bold mt-2 tracking-tight ${strongText}`}>{formatCurrencyValue(totalOutstandingPoolGhs)}</p>
          {totalTopUpLeftGhs > 0 && <p className="text-2xs text-slate-500 mt-1">Includes {formatCurrencyValue(totalTopUpLeftGhs)} of top-ups still to pay</p>}
        </div>
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Expected so far</p>
          <p className={`font-display text-2xl font-bold mt-2 tracking-tight ${strongText}`}>{formatCurrencyValue(totalExpectedPoolGhs)}</p>
        </div>
      </div>

      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
          <h3 className={`text-base font-bold ${strongText}`}>Members</h3>
          <div className="flex gap-2 w-full sm:w-auto">
            <input type="text" placeholder="Search member by name or email..." value={searchFilter} onChange={(e) => setSearchFilter(e.target.value)} className={inputBgStyle} style={{ width: '100%', maxWidth: '260px', minWidth: 0 }} />

            {/* RBAC: Only Admin or Financial Analyst can log payments */}
            {canLogPayments && (
              <button type="button" onClick={() => setShowPayModal(true)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold rounded-lg cursor-pointer whitespace-nowrap shrink-0">+ Log Payment</button>
            )}
          </div>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className={`border-b text-2xs font-bold text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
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
              {filteredMembers.map((member) => (
                <tr key={member.id} className="hover:bg-slate-500/5 transition-colors">
                  <td className="py-3.5 pl-2">
                    <div className={`font-semibold text-xs ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{member.name}</div>
                    <div className="text-2xs text-slate-400">{member.email}</div>
                    {member.duesStartMonth && member.duesStartMonth > launchKey && member.status !== 'Not started' && (
                      <div className="text-2xs text-slate-500">Owes from {formatMonthKey(member.duesStartMonth)}</div>
                    )}
                  </td>
                  <td className={`py-3.5 font-medium text-xs ${bodyText}`}>{formatCurrencyValue(member.amountDueGhs)}</td>
                  <td className={`py-3.5 font-bold text-xs ${paidTextClass(member)}`}>
                    {formatCurrencyValue(member.amountPaidGhs)}
                    {member.creditGhs > 0 && <div className="text-2xs font-semibold text-emerald-500">+{formatCurrencyValue(member.creditGhs)} credit</div>}
                  </td>
                  <td className="py-3.5">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-2xs font-semibold ${statusBadgeClass(member.status)}`}>{statusLabel(member)}</span>
                    {member.topUpLeftGhs > 0 && <div className="text-2xs text-slate-500 mt-1">{topUpText(member)}</div>}
                  </td>
                  <td className="py-3.5 pr-2 text-right">
                    <button
                      type="button"
                      disabled={isLoadingDetail}
                      onClick={() => openBreakdown(member)}
                      className={`text-2xs font-bold px-2.5 py-1 rounded-lg cursor-pointer transition-colors disabled:opacity-50 ${monthsButtonClass(member)}`}
                    >
                      {monthsButtonLabel(member)}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phone cards: the table above is hidden below the md breakpoint. */}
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
                  <div className="text-2xs text-slate-400 break-all">{member.email}</div>
                  {member.duesStartMonth && member.duesStartMonth > launchKey && member.status !== 'Not started' && (
                    <div className="text-2xs text-slate-500">Owes from {formatMonthKey(member.duesStartMonth)}</div>
                  )}
                </div>
                <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold ${statusBadgeClass(member.status)}`}>{statusLabel(member)}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-2xs">
                <div>
                  <p className="text-slate-500">Required due</p>
                  <p className={`font-medium ${bodyText}`}>{formatCurrencyValue(member.amountDueGhs)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Amount paid</p>
                  <p className={`font-bold ${paidTextClass(member)}`}>{formatCurrencyValue(member.amountPaidGhs)}</p>
                  {member.creditGhs > 0 && <p className="text-2xs font-semibold text-emerald-500">+{formatCurrencyValue(member.creditGhs)} credit</p>}
                </div>
              </div>
              {member.topUpLeftGhs > 0 && <p className="text-2xs text-slate-500">{topUpText(member)}</p>}
              <button
                type="button"
                disabled={isLoadingDetail}
                onClick={() => openBreakdown(member)}
                className={`w-full text-2xs font-bold px-3 py-2 rounded-lg cursor-pointer transition-colors disabled:opacity-50 ${monthsButtonClass(member)}`}
              >
                {monthsButtonLabel(member)} · view months
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Month-by-month view for one member */}
      {viewingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setViewingMember(null)}>
          <div className={`w-full max-w-md max-h-[85vh] overflow-y-auto p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
            <div>
              <h3 className="text-base font-bold">Month by month</h3>
              <p className={`text-sm font-bold mt-1 ${strongText}`}>{viewingMember.name}</p>
              {breakdown && (
                <p className="text-2xs text-slate-500 mt-0.5">
                  {breakdown.start_month ? `Owes from ${formatMonthKey(breakdown.start_month, 'long')}` : 'Dues start month not set yet'}
                </p>
              )}
            </div>

            {isLoadingDetail && <p className="text-xs text-slate-500 text-center py-6">Loading...</p>}

            {breakdown && !isLoadingDetail && (
              <>
                <div className={`grid grid-cols-3 gap-2 text-center rounded-lg p-3 ${rowBg}`}>
                  <div>
                    <p className="text-2xs text-slate-500">Paid</p>
                    <p className={`text-xs font-bold ${strongText}`}>{formatCurrencyValue(breakdown.total_paid)}</p>
                  </div>
                  <div>
                    <p className="text-2xs text-slate-500">Still owed</p>
                    <p className={`text-xs font-bold ${breakdown.outstanding > 0 ? 'text-rose-400' : 'text-emerald-500'}`}>{formatCurrencyValue(breakdown.outstanding)}</p>
                  </div>
                  <div>
                    <p className="text-2xs text-slate-500">Credit</p>
                    <p className={`text-xs font-bold ${breakdown.credit > 0 ? 'text-emerald-500' : strongText}`}>{formatCurrencyValue(breakdown.credit)}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  {breakdown.months.length === 0 && (
                    <p className="text-xs text-slate-500 text-center py-4">
                      {breakdown.start_month ? 'No months have fallen due yet.' : 'Nothing is owed until a dues start month is set (Users → Manage Access).'}
                    </p>
                  )}
                  {breakdown.months.map((mo) => {
                    const coveredBy = breakdown.payments
                      .map((p) => ({ p, c: p.covers.find(c => c.month === mo.month) }))
                      .filter((x): x is { p: BreakdownPayment; c: { month: string; amount: number } } => !!x.c);
                    return (
                      <div key={mo.month} className={`rounded-lg px-3 py-2 ${rowBg}`}>
                        <div className="flex items-center justify-between text-xs">
                          <span className={bodyText}>{formatMonthKey(mo.month)}{mo.top_up_pay_by && <span className="text-slate-500"> · top-up</span>}</span>
                          <div className="flex items-center gap-2">
                            {mo.status !== 'Cleared' && <span className="text-slate-500">{formatCurrencyValue(mo.allocated)} / {formatCurrencyValue(mo.required)}</span>}
                            <span className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-2xs font-bold ${mo.status === 'Paid' ? 'bg-emerald-500/10 text-emerald-500' : mo.status === 'Partial' ? 'bg-amber-500/10 text-amber-500' : mo.status === 'Cleared' || mo.top_up_pay_by ? 'bg-slate-500/10 text-slate-400' : 'bg-rose-500/10 text-rose-500'}`}>{mo.status === 'Missing' && mo.top_up_pay_by ? 'To pay' : mo.status}</span>
                          </div>
                        </div>
                        {coveredBy.length > 0 && (
                          <p className="text-2xs text-slate-500 mt-1">
                            Covered by {coveredBy.map(({ p, c }) => `${p.payment_month ? formatMonthKey(p.payment_month) : 'earlier'} payment (${formatGhs(c.amount)})`).join(' + ')}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2 pt-1">
                  <h4 className="text-2xs font-bold text-slate-400">Payments</h4>
                  {breakdown.payments.length === 0 && <p className="text-xs text-slate-500">No payments logged yet.</p>}
                  {breakdown.payments.map((payment) => (
                    <div key={payment.id} className={`rounded-lg px-3 py-2 text-2xs space-y-1 ${rowBg}`}>
                      <div className="flex items-center justify-between gap-3">
                        <span className={`font-bold ${strongText}`}>
                          {formatGhs(payment.amount)}
                          <span className="font-medium text-slate-500"> · paid in {payment.payment_month ? formatMonthKey(payment.payment_month) : 'an earlier month'}</span>
                        </span>
                        {canLogPayments && (
                          <div className="flex gap-3 shrink-0">
                            <button type="button" onClick={() => openEditPayment(payment)} className="text-indigo-400 hover:text-indigo-300 font-bold cursor-pointer">Correct</button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDuesEntry(payment)}
                              disabled={deletingEntryId === payment.id}
                              className="text-rose-400 hover:text-rose-300 font-bold cursor-pointer disabled:opacity-50"
                            >
                              {deletingEntryId === payment.id ? 'Removing...' : 'Remove'}
                            </button>
                          </div>
                        )}
                      </div>
                      {editingPayment?.id === payment.id && (
                        <form onSubmit={handleCorrectPayment} className="space-y-2 py-2">
                          <div className="flex gap-2">
                            <input type="number" step="any" min="0" aria-label="Correct amount in GHS" value={editAmount} onChange={e => setEditAmount(e.target.value)} className={`${inputBgStyle} w-full`} required />
                            <select aria-label="Payment month" value={editMonth} onChange={e => setEditMonth(e.target.value)} className={`${inputBgStyle} w-full`}>
                              {!payment.payment_month && <option value="">Month not set</option>}
                              {payMonthOptions.map(key => <option key={key} value={key}>{formatMonthKey(key, 'long')}</option>)}
                            </select>
                          </div>
                          <input type="text" placeholder="Reason for the correction" value={editReason} onChange={e => setEditReason(e.target.value)} className={`${inputBgStyle} w-full`} minLength={3} maxLength={500} required />
                          <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setEditingPayment(null)} className="px-3 py-1.5 text-2xs font-bold text-slate-400 cursor-pointer">Cancel</button>
                            <button type="submit" disabled={isSavingEdit} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-2xs font-bold rounded-lg cursor-pointer">{isSavingEdit ? 'Saving...' : 'Save correction'}</button>
                          </div>
                        </form>
                      )}
                      <p className="text-slate-500">
                        Covers: {describeCovers(payment, breakdown.months)}
                      </p>
                      <p className="text-2xs text-slate-500">
                        Logged {new Date(payment.created_at).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' })}
                        {payment.logged_by_name ? ` by ${payment.logged_by_name}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}

            <button type="button" onClick={() => setViewingMember(null)} className={`w-full py-2 rounded-xl text-xs font-semibold cursor-pointer ${isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}>Close</button>
          </div>
        </div>
      )}

      {showPayModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
          <div className="flex min-h-full items-center justify-center p-4" onClick={closePayModal}>
            <form onSubmit={handleRecordPayment} className={`w-full max-w-sm p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
              <h3 className="text-base font-bold">Log a payment</h3>
              <div className="space-y-3">
                <select
                  value={selectedUserId}
                  onChange={(e) => { setSelectedUserId(e.target.value); setPreview(null); }}
                  className={`${inputBgStyle} w-full py-2`}
                  required
                >
                  <option value="">Choose a member</option>
                  {membersList.map(m => <option key={m.id} value={m.id}>{m.name} (@{m.email})</option>)}
                </select>

                <div className="space-y-1">
                  <label className="text-2xs font-semibold text-slate-400">Payment month (when it was paid)</label>
                  <select value={payMonth} onChange={e => setPayMonth(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                    {payMonthOptions.map(key => <option key={key} value={key}>{formatMonthKey(key, 'long')}</option>)}
                  </select>
                  <p className="text-2xs text-slate-500">This labels the entry. The money settles unpaid monthly dues first, oldest first, then any top-up.</p>
                </div>

                <input type="number" step="any" placeholder="Amount Paid in GHS" value={payAmountGhs} onChange={e => setPayAmountGhs(e.target.value)} className={`${inputBgStyle} w-full py-2`} required />

                {visiblePreview && (
                  <div className={`rounded-lg p-3 text-2xs space-y-1 ${rowBg}`}>
                    {visiblePreview.months.length > 0 ? (
                      <p className={bodyText}>
                        <span className="font-semibold">This will cover: </span>
                        {visiblePreview.months.map(m => (
                          m.already + m.covered >= m.required
                            ? formatMonthKey(m.month)
                            : `${formatMonthKey(m.month)} (${formatGhs(m.covered)} of ${formatGhs(m.required)})`
                        ) + (m.top_up_pay_by ? ' top-up' : '')).join(', ')}
                      </p>
                    ) : (
                      <p className="text-slate-500">Nothing is due yet for this member.</p>
                    )}
                    {visiblePreview.credit > 0 && (
                      <p className="text-emerald-500 font-semibold">{formatGhs(visiblePreview.credit)} will be kept as advance credit.</p>
                    )}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={closePayModal} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
                <button type="submit" disabled={isSubmittingPay} className="px-4 py-1.5 bg-emerald-600 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isSubmittingPay ? 'Saving...' : 'Save payment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {isAdmin && showAdjustModal && (
        <AdjustMonthsModal
          isDarkMode={isDarkMode}
          members={membersList.filter(m => m.duesStartMonth).map(m => ({ id: m.id, name: m.name }))}
          monthOptions={monthKeysBetween(launchKey, dueKey)}
          onClose={() => setShowAdjustModal(false)}
          onSaved={() => {
            setShowAdjustModal(false);
            triggerToast('Past months adjusted.');
            setRefreshTrigger(prev => prev + 1);
          }}
        />
      )}
      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
