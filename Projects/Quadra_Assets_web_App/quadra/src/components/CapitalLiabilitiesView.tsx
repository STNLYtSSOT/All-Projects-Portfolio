import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, getRate, formatCurrency as formatCurrencyShared } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import { getContainerBg, getCompactInputStyle } from '../lib/theme';

interface CapitalLiabilitiesProps {
  type: 'capital' | 'liabilities';
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  permissionTier: string;
}

interface LedgerItem {
  id: string;
  created_at: string;
  description: string;
  category: string;
  base_currency: CurrencyCode;
  input_amount: number;
  amount_in_ghs: number;
  status: 'Completed' | 'Pending';
}

    export default function CapitalLiabilitiesView({ type, isDarkMode, activeCurrency, setActiveCurrency, permissionTier }: CapitalLiabilitiesProps) {
  // Only the finance team adds entries; the database enforces the same rule.
  const canAddEntries = permissionTier === 'Admin' || permissionTier === 'Financial Analyst';
  const [ledgerEntries, setLedgerEntries] = useState<LedgerItem[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [refreshCounter, setRefreshCounter] = useState(0);


  // New log data collection field captures
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [inputAmount, setInputAmount] = useState('');
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>('GHS');
  const [status, setStatus] = useState<'Completed' | 'Pending'>('Completed');

  const containerBg = getContainerBg(isDarkMode);
  const cardBg = isDarkMode ? 'bg-[#161C2A] border-slate-800' : 'bg-slate-50 border-slate-100';
  
  const formInputStyle = getCompactInputStyle(isDarkMode);

  // Unified data loader block safely isolating dependencies 
  useEffect(() => {
    const fetchLedgerData = async () => {
      try {
        const { data, error } = await supabase
          .from('company_ledgers')
          .select('*')
          .eq('entry_type', type)
          .order('created_at', { ascending: false });
        if (data && !error) setLedgerEntries(data);
      } catch (err) {
        console.error('Ledger extraction procedure failed:', err);
      }
    };

    fetchLedgerData();
    
  }, [type, refreshCounter]);


   const handleLogTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(inputAmount);
    if (!description.trim() || !category.trim() || isNaN(parsedAmount)) return;

    try {
      setIsSaving(true);
      const { data: { user } } = await supabase.auth.getUser();
      
      // Live rate at the moment of entry, persisted alongside the
      // record — so this row can always be reconciled back to the exact
      // rate that produced its GHS value, even after rates move.
      const rateAtEntry = getRate(inputCurrency);
      const calculatedGhsAmount = parsedAmount * rateAtEntry;

      const { error } = await supabase
        .from('company_ledgers')
        .insert({
          entry_type: type,
          description: description.trim(),
          category: category.trim(),
          base_currency: inputCurrency,
          input_amount: parsedAmount,
          amount_in_ghs: calculatedGhsAmount,
          fx_rate_used: rateAtEntry,
          status,
          logged_by: user?.id || null
        });

      if (error) throw error;

      // Clean out variables upon complete insert success loops
      setDescription('');
      setCategory('');
      setInputAmount('');
      setShowAddForm(false);
      setRefreshCounter(prev => prev + 1);
    } catch (err: unknown) {
      console.error('Failed processing institutional entry logs transaction:', err instanceof Error ? err.message : 'Unknown error');
      alert('Error updating transaction ledger records.');
    } finally {
      setIsSaving(false);
    }
  };

   // Dynamic value format tool: Converts the core GHS database numbers out to the chosen viewing currency
  const formatValue = (ghsAmount: number) => formatCurrencyShared(ghsAmount, activeCurrency);

  // Real CSV export, replacing a button that previously only showed an
  // alert() claiming to export without producing any file. Exports the
  // GHS base amount (not the currently-displayed converted currency),
  // since that's the stable, unambiguous figure for a data export.
  const handleExportCsv = () => {
    const headers = ['Date', 'Description', 'Category', 'Amount (GHS)', 'Status'];
    const rows = ledgerEntries.map(row => [
      new Date(row.created_at).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }),
      `"${row.description.replace(/"/g, '""')}"`,
      `"${row.category.replace(/"/g, '""')}"`,
      row.amount_in_ghs.toFixed(2),
      row.status,
    ]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quadra-${type}-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Automated mathematical aggregation blocks running across your active database categories
  const aggregateCategorySum = (targetCategoryKeyword: string) => {
    const totalGhs = ledgerEntries
      .filter(item => item.category.toLowerCase().includes(targetCategoryKeyword.toLowerCase()))
      .reduce((sum, currentItem) => sum + Number(currentItem.amount_in_ghs), 0);
    return totalGhs;
  };

  const getDynamicMetricSummaries = () => {
    if (type === 'capital') {
      const paidInGhs = aggregateCategorySum('capital');
      const earningsGhs = aggregateCategorySum('earnings');
      const injectionGhs = aggregateCategorySum('shareholder');
      const grandTotalGhs = paidInGhs + earningsGhs + injectionGhs || 1; // Prevents division by zero errors
      return [
        { name: 'Total Paid-in Capital', value: formatValue(paidInGhs), percentage: `${Math.round((paidInGhs / grandTotalGhs) * 100)}% of pool`, progress: Math.round((paidInGhs / grandTotalGhs) * 100), color: 'bg-emerald-500' },
        { name: 'Retained Earnings', value: formatValue(earningsGhs), percentage: `${Math.round((earningsGhs / grandTotalGhs) * 100)}% of pool`, progress: Math.round((earningsGhs / grandTotalGhs) * 100), color: 'bg-indigo-500' },
        { name: 'Shareholder Injections', value: formatValue(injectionGhs), percentage: `${Math.round((injectionGhs / grandTotalGhs) * 100)}% of pool`, progress: Math.round((injectionGhs / grandTotalGhs) * 100), color: 'bg-sky-500' },
      ];
    } else {
      const bankDebtGhs = aggregateCategorySum('debt');
      const payablesGhs = aggregateCategorySum('payable');
      const accruedGhs = aggregateCategorySum('accrued');
      const grandTotalGhs = bankDebtGhs + payablesGhs + accruedGhs || 1;
      return [
        { name: 'Long-term Bank Loans', value: formatValue(bankDebtGhs), percentage: `${Math.round((bankDebtGhs / grandTotalGhs) * 100)}% of debt`, progress: Math.round((bankDebtGhs / grandTotalGhs) * 100), color: 'bg-amber-500' },
        { name: 'Accounts Payable', value: formatValue(payablesGhs), percentage: `${Math.round((payablesGhs / grandTotalGhs) * 100)}% of debt`, progress: Math.round((payablesGhs / grandTotalGhs) * 100), color: 'bg-rose-500' },
        { name: 'Accrued Expenses', value: formatValue(accruedGhs), percentage: `${Math.round((accruedGhs / grandTotalGhs) * 100)}% of debt`, progress: Math.round((accruedGhs / grandTotalGhs) * 100), color: 'bg-orange-500' },
      ];
    }
  };

  const currentStats = getDynamicMetricSummaries();
  const pageHeaderInfo = type === 'capital' 
    ? { title: 'Equity & Capital Investments', subtitle: 'Track your organization’s initial funding, retained earnings, and investment injections.', categoryLabel: 'e.g., Paid-in Capital, Ret Earnings, Shareholder' }
    : { title: 'Company Liabilities & Obligations', subtitle: 'Monitor short-term accounts payable, outstanding operational notes, and long-term debt bounds.', categoryLabel: 'e.g., Bank Debt, Accounts Payable, Accrued Exp' };


    

      return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* Top Header Block incorporating responsive live currency action toggles */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{pageHeaderInfo.title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{pageHeaderInfo.subtitle}</p>
        </div>
        
        <div className="flex items-center gap-2 self-start xl:self-center">
          {/* Currency Toggle Buttons Grid Row */}
          <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} />
          {canAddEntries && <button onClick={() => setShowAddForm(!showAddForm)} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer">{showAddForm ? 'Cancel Log' : '+ Add Transaction Record'}</button>}
        </div>
      </div>

      {/* Conditionally rendered Data Collection Entry Deck Panel */}
      {showAddForm && canAddEntries && (
        <form onSubmit={handleLogTransaction} className={`p-5 rounded-2xl border space-y-4 max-w-2xl ${containerBg}`}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Institutional Ledger Logging Hub</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <input type="text" placeholder="Source / Description" value={description} onChange={(e) => setDescription(e.target.value)} className={formInputStyle} required />
            <input type="text" placeholder={pageHeaderInfo.categoryLabel} value={category} onChange={(e) => setCategory(e.target.value)} className={formInputStyle} required />
            <input type="number" step="any" placeholder="Input Amount" value={inputAmount} onChange={(e) => setInputAmount(e.target.value)} className={formInputStyle} required />
            <select value={inputCurrency} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setInputCurrency(e.target.value as CurrencyCode)}
                className={formInputStyle}>
              <option value="GHS">Ghana Cedi (GH₵)</option><option value="USD">US Dollar ($)</option><option value="EUR">Euro (€)</option><option value="GBP">British Pound (£)</option>
            </select>
          </div>
          <div className="flex items-center gap-3 border-t border-slate-800/40 pt-3">
            <select value={status} onChange={(e) => setStatus(e.target.value as 'Completed' | 'Pending')} className={formInputStyle}>
              <option value="Completed">Completed</option><option value="Pending">Pending</option>
            </select>
            <button type="submit" disabled={isSaving} className="ml-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer">{isSaving ? 'Processing...' : 'Execute Entry Log'}</button>
          </div>
        </form>
      )}

      {/* Metric Summaries Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {currentStats.map((stat, idx) => (
          <div key={idx} className={`p-5 rounded-2xl border ${containerBg}`}>
            <p className="text-xs font-medium text-slate-400">{stat.name}</p>
            <div className="flex items-baseline justify-between mt-2">
              <p className={`text-2xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{stat.value}</p>
              <span className="text-[10px] font-semibold text-slate-400">{stat.percentage}</span>
            </div>
            <div className={`w-full h-1.5 rounded-full mt-4 overflow-hidden ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>
              <div style={{ width: `${isNaN(stat.progress) ? 0 : stat.progress}%` }} className={`h-full ${stat.color} rounded-full`} />
            </div>
          </div>
        ))}
      </div>

            {/* Ledger History Breakdown Table Block Container */}
      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Ledger Transactions</h3>
          <button onClick={handleExportCsv} disabled={ledgerEntries.length === 0} className="text-xs font-semibold text-indigo-500 hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:no-underline">Export CSV</button>
        </div>

        {/* Desktop View Table Interface Layout */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <th className="pb-3 pl-2">Date</th>
                <th className="pb-3">Source / Description</th>
                <th className="pb-3">Category</th>
                <th className="pb-3">Amount</th>
                <th className="pb-3 pr-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
              {ledgerEntries.map((row) => (
                <tr key={row.id} className="hover:bg-slate-500/5 transition-colors group">
                  <td className="py-3.5 pl-2 text-slate-400 text-xs">{new Date(row.created_at).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' })}</td>
                  <td className={`py-3.5 font-medium text-xs ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.description}</td>
                  <td className="py-3.5">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-medium ${cardBg}`}>{row.category}</span>
                  </td>
                  <td className={`py-3.5 font-bold text-xs ${type === 'capital' ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {type === 'capital' ? '+' : '-'}{formatValue(row.amount_in_ghs)}
                  </td>
                  <td className="py-3.5 pr-2 text-right">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${row.status === 'Completed' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}`}>
                      <span className={`w-1 h-1 rounded-full ${row.status === 'Completed' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {/* Mobile View Stacked Blocks List Layout Container */}
        <div className="block md:hidden space-y-3">
          {ledgerEntries.map((row) => (
            <div key={row.id} className={`p-4 rounded-xl border flex flex-col gap-2 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">{new Date(row.created_at).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' })}</span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold ${row.status === 'Completed' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}`}>{row.status}</span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h4 className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{row.description}</h4>
                  <span className={`inline-block px-1.5 py-0.5 rounded-md text-[9px] font-medium mt-1 border ${cardBg}`}>{row.category}</span>
                </div>
                <span className={`text-xs font-black tracking-tight shrink-0 ${type === 'capital' ? 'text-emerald-500' : 'text-rose-500'}`}>
                  {type === 'capital' ? '+' : '-'}{formatValue(row.amount_in_ghs)}
                </span>
              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
