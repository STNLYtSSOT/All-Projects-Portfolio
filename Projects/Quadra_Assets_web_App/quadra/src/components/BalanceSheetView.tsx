import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, formatCurrency as formatCurrencyShared } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import { getContainerBg } from '../lib/theme';

interface BalanceSheetViewProps {
  isDarkMode: boolean;
}

interface FinancialStatementLine {
  name: string;
  amount: number;
}

  export default function BalanceSheetView({ isDarkMode }: BalanceSheetViewProps) {
  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>('USD');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationDate, setGenerationDate] = useState<string | null>(null);
  const [statementReference, setStatementReference] = useState<string | null>(null);

  // Live aggregated base structural storage arrays tracking quantities in pure base GHS
  const [currentAssets, setCurrentAssets] = useState<FinancialStatementLine[]>([]);
  const [nonCurrentAssets, setNonCurrentAssets] = useState<FinancialStatementLine[]>([]);
  const [liabilities, setLiabilities] = useState<FinancialStatementLine[]>([]);
  const [equity, setEquity] = useState<FinancialStatementLine[]>([]);

  const containerBg = getContainerBg(isDarkMode);
  const rowBorder = isDarkMode ? 'border-slate-800/60' : 'border-slate-100';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const bodyText = isDarkMode ? 'text-slate-300' : 'text-slate-700';
  const dividerBorder = isDarkMode ? 'border-slate-800' : 'border-slate-200';

  const compileInstitutionalFinancialLedgers = async () => {
    try {
      // 1. Dues figures come from the database (the same calculation the Dues
      // page uses): cash collected, what members still owe from their own start
      // month, and any payments received in advance.
      const { data: duesTotalsData } = await supabase.rpc('get_dues_totals');
      const duesTotals = Array.isArray(duesTotalsData) ? duesTotalsData[0] : duesTotalsData;
      const totalCollectedDuesGhs = Number(duesTotals?.collected_ghs ?? 0);
      const duesOutstandingGhs = Number(duesTotals?.outstanding_ghs ?? 0);
      const duesAdvanceGhs = Number(duesTotals?.credit_ghs ?? 0);

      setCurrentAssets([
        { name: 'Cash Liquidity Reserve (Dues Pools)', amount: totalCollectedDuesGhs },
        { name: 'Member Dues Receivable Accounts', amount: duesOutstandingGhs }
      ]);

      // 2. Fetch live investments positions allocations
      const { data: portfolio } = await supabase.from('investment_portfolios').select('asset_class, invested_amount_ghs, current_valuation_ghs');
      const activePortfolio = portfolio || [];
      
      const equitiesWorthGhs = activePortfolio.filter(p => p.asset_class === 'Equities').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const treasuriesWorthGhs = activePortfolio.filter(p => p.asset_class === 'Fixed Income').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const propertyWorthGhs = activePortfolio.filter(p => p.asset_class === 'Real Estate').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const netPortfolioInvestedGhs = activePortfolio.reduce((s, p) => s + Number(p.invested_amount_ghs), 0);
      const netPortfolioValuationGhs = activePortfolio.reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const portfolioYieldSurplusGhs = Math.max(0, netPortfolioValuationGhs - netPortfolioInvestedGhs);

      setNonCurrentAssets([
        { name: 'Venture & Growth Equities', amount: equitiesWorthGhs },
        { name: 'Government Treasuries / Bonds', amount: treasuriesWorthGhs },
        { name: 'Commodities & Real Estate', amount: propertyWorthGhs }
      ]);

            // 3. Fetch live records entries from company corporate ledgers
      const { data: corporateLedgers } = await supabase.from('company_ledgers').select('entry_type, category, amount_in_ghs');
      const activeLedgers = corporateLedgers || [];

      const bankLoansGhs = activeLedgers.filter(l => l.entry_type === 'liabilities' && l.category.toLowerCase().includes('debt')).reduce((s, l) => s + Number(l.amount_in_ghs), 0);
      const accountsPayableGhs = activeLedgers.filter(l => l.entry_type === 'liabilities' && l.category.toLowerCase().includes('payable')).reduce((s, l) => s + Number(l.amount_in_ghs), 0);
      const accruedExpensesGhs = activeLedgers.filter(l => l.entry_type === 'liabilities' && l.category.toLowerCase().includes('accrued')).reduce((s, l) => s + Number(l.amount_in_ghs), 0);

      setLiabilities([
        { name: 'Long-term Bank Loans / Notes', amount: bankLoansGhs },
        { name: 'Accounts Payable (AWS, Leases)', amount: accountsPayableGhs },
        { name: 'Accrued Operational Expenses', amount: accruedExpensesGhs },
        { name: 'Member Dues Received in Advance', amount: duesAdvanceGhs }
      ]);

      const paidInCapitalGhs = activeLedgers.filter(l => l.entry_type === 'capital' && l.category.toLowerCase().includes('capital')).reduce((s, l) => s + Number(l.amount_in_ghs), 0);
      const retainedEarningsGhs = activeLedgers.filter(l => l.entry_type === 'capital' && l.category.toLowerCase().includes('earnings')).reduce((s, l) => s + Number(l.amount_in_ghs), 0);
      const injectionsGhs = activeLedgers.filter(l => l.entry_type === 'capital' && l.category.toLowerCase().includes('shareholder')).reduce((s, l) => s + Number(l.amount_in_ghs), 0);

      setEquity([
        { name: 'Total Paid-in Capital Shares', amount: paidInCapitalGhs },
        { name: 'Retained Earnings Pool Allocation', amount: retainedEarningsGhs },
        { name: 'Shareholder Funding Injections', amount: injectionsGhs },
        { name: 'Unrealised Portfolio Yield Surplus', amount: portfolioYieldSurplusGhs }
      ]);

    } catch (err) {
      console.error('Statement synthesis extraction aborted:', err);
    }
  };

  const handleGenerate = () => {
    setIsGenerating(true);
    compileInstitutionalFinancialLedgers();
    setTimeout(() => {
      setIsGenerating(false);
      setGenerationDate(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
      setStatementReference(`BS-${Math.floor(100000 + Math.random() * 900000)}`);
    }, 1200);
  };

  // Convert and format value arrays dynamically on change
  const formatCurrency = (ghsAmount: number) => formatCurrencyShared(ghsAmount, activeCurrency);

    const totalAssetsGhs = currentAssets.reduce((sum, item) => sum + item.amount, 0) + nonCurrentAssets.reduce((sum, item) => sum + item.amount, 0);
  const totalLiabilitiesGhs = liabilities.reduce((sum, item) => sum + item.amount, 0);
  const totalEquityGhs = equity.reduce((sum, item) => sum + item.amount, 0);
  const totalLiabilitiesAndEquityGhs = totalLiabilitiesGhs + totalEquityGhs;


    return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* View Header Section */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold tracking-tight ${strongText}`}>Financial Balance Sheet Statement</h2>
          <p className="text-xs text-slate-400 mt-0.5">Generate, audit, and export real-time statements showing accounting equilibrium (Assets = Liabilities + Equity).</p>
        </div>
        
        <div className="flex items-center gap-3 self-start xl:self-center">
          {/* Active Conversion Toggle Filter Row */}
          {generationDate && (
            <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} />
          )}
          <button 
            onClick={handleGenerate} disabled={isGenerating}
            className="px-5 py-2.5 bg-linear-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white rounded-xl text-xs font-semibold shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 transform active:scale-95"
          >
            {isGenerating ? (
              <><span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />Compiling...</>
            ) : (
              <><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>Generate Statement</>
            )}
          </button>
        </div>
      </div>

      {generationDate ? (
        <div className="space-y-6 animate-fade-in">
          
          {/* Metadata Compliance Bar */}
          <div className={`p-4 rounded-xl border flex items-center justify-between text-xs ${containerBg}`}>
            <span className="text-slate-400">Statement Reference: <span className={`font-mono ${strongText}`}>{statementReference}</span></span>
            <span className="text-slate-400">Compiled Status: <span className="text-emerald-400 font-medium">{generationDate}</span></span>
          </div>

          {/* Core Balance Sheet Matrix Document layout container */}
          <div className={`p-6 md:p-8 rounded-3xl border space-y-8 ${containerBg}`}>
            <div className={`text-center border-b ${dividerBorder} pb-6`}>
              <h3 className={`text-base font-bold tracking-tight ${strongText}`}>Quadra Assets Corp Statement of Financial Position</h3>
              <p className="text-[11px] text-slate-500 mt-1">Values computed in real-time across company asset registers.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
              
              {/* LEFT COLUMN: ASSETS REGISTER */}
              <div className="space-y-4">
                <h4 className={`text-xs font-black uppercase tracking-wider text-sky-400 border-b ${dividerBorder} pb-1`}>1. Assets</h4>
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-400 pl-1">Current Assets</p>
                  {currentAssets.map((item, idx) => (
                    <div key={idx} className={`flex justify-between text-xs py-2 pl-3 border-b ${rowBorder}`}><span className={bodyText}>{item.name}</span><span className={`font-medium ${strongText}`}>{formatCurrency(item.amount)}</span></div>
                  ))}
                </div>
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-bold text-slate-400 pl-1">Non-Current Investments</p>
                  {nonCurrentAssets.map((item, idx) => (
                    <div key={idx} className={`flex justify-between text-xs py-2 pl-3 border-b ${rowBorder}`}><span className={bodyText}>{item.name}</span><span className={`font-medium ${strongText}`}>{formatCurrency(item.amount)}</span></div>
                  ))}
                </div>
                <div className={`flex justify-between text-xs font-bold bg-slate-500/5 p-3 rounded-xl border ${dividerBorder} mt-4`}>
                  <span className={strongText}>TOTAL ASSETS</span><span className="text-sky-400 font-black">{formatCurrency(totalAssetsGhs)}</span>
                </div>
              </div>

              {/* RIGHT COLUMN: LIABILITIES & EQUITY REGISTERS */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <h4 className={`text-xs font-black uppercase tracking-wider text-rose-400 border-b ${dividerBorder} pb-1`}>2. Liabilities</h4>
                  {liabilities.map((item, idx) => (
                    <div key={idx} className={`flex justify-between text-xs py-2 pl-3 border-b ${rowBorder}`}><span className={bodyText}>{item.name}</span><span className={`font-medium ${strongText}`}>{formatCurrency(item.amount)}</span></div>
                  ))}
                  <div className="flex justify-between text-[11px] font-bold text-slate-400 p-2 text-right"><span>Total Obligations:</span><span className={bodyText}>{formatCurrency(totalLiabilitiesGhs)}</span></div>
                </div>
                <div className="space-y-2 pt-2">
                  <h4 className={`text-xs font-black uppercase tracking-wider text-indigo-400 border-b ${dividerBorder} pb-1`}>3. Capital & Shareholder Equity</h4>
                  {equity.map((item, idx) => (
                    <div key={idx} className={`flex justify-between text-xs py-2 pl-3 border-b ${rowBorder}`}><span className={bodyText}>{item.name}</span><span className={`font-medium ${strongText}`}>{formatCurrency(item.amount)}</span></div>
                  ))}
                </div>
                <div className={`flex justify-between text-xs font-bold bg-slate-500/5 p-3 rounded-xl border ${dividerBorder} mt-4`}>
                  <span className={strongText}>TOTAL LIABILITIES & EQUITY</span><span className="text-indigo-400 font-black">{formatCurrency(totalLiabilitiesAndEquityGhs)}</span>
                </div>
              </div>

            </div>

            {/* Equilibrium Verification Tag Alert */}
            {Math.abs(totalAssetsGhs - totalLiabilitiesAndEquityGhs) < 1 && (
              <div className={`pt-6 border-t ${dividerBorder} text-center text-xs text-emerald-400 font-semibold flex items-center justify-center gap-1.5 bg-emerald-500/5 p-3 rounded-xl`}>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Ledger Equilibrium Balanced Perfectly ( {formatCurrency(totalAssetsGhs)} )
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Empty State */
        <div className={`p-16 text-center rounded-3xl border border-dashed ${isDarkMode ? 'border-slate-700/60' : 'border-slate-300'} ${containerBg}`}>
          <div className="w-12 h-12 rounded-2xl bg-indigo-600/10 text-indigo-400 flex items-center justify-center mx-auto mb-4"><svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg></div>
          <h3 className={`text-sm font-bold ${strongText}`}>No Statement Compiled</h3>
        </div>
      )}
    </div>
  );
}
