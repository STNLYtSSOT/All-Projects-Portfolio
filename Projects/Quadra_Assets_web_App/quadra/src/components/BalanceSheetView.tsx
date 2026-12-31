import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, DEFAULT_CURRENCY, formatCurrency as formatCurrencyShared, getRate, getRatesFetchedAt } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import { getContainerBg } from '../lib/theme';
import { getFinancialPosition } from '../lib/financialPosition';

interface BalanceSheetViewProps {
  isDarkMode: boolean;
  permissionTier: string;
}

interface FinancialStatementLine {
  name: string;
  amount: number;
}

  export default function BalanceSheetView({ isDarkMode, permissionTier }: BalanceSheetViewProps) {
  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [generationDate, setGenerationDate] = useState<Date | null>(null);
  const [statementReference, setStatementReference] = useState<string | null>(null);

  // Live aggregated base structural storage arrays tracking quantities in pure base GHS
  const [currentAssets, setCurrentAssets] = useState<FinancialStatementLine[]>([]);
  const [nonCurrentAssets, setNonCurrentAssets] = useState<FinancialStatementLine[]>([]);
  const [liabilities, setLiabilities] = useState<FinancialStatementLine[]>([]);
  const [equity, setEquity] = useState<FinancialStatementLine[]>([]);
  const [overdraftGhs, setOverdraftGhs] = useState(0);

  // Same people who can enter finance records.
  const canExport = permissionTier === 'Admin' || permissionTier === 'Financial Analyst';

  const containerBg = getContainerBg(isDarkMode);
  const rowBorder = isDarkMode ? 'border-slate-800/60' : 'border-slate-100';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const bodyText = isDarkMode ? 'text-slate-300' : 'text-slate-700';
  const dividerBorder = isDarkMode ? 'border-slate-800' : 'border-slate-200';

  /** Returns false when any figure could not be loaded. */
  const compileInstitutionalFinancialLedgers = async (): Promise<boolean> => {
    try {
      // 1. Dues figures come from the database (the same calculation the Dues
      // page uses): cash collected, what members still owe from their own start
      // month, and any payments received in advance.
      const { data: duesTotalsData, error: duesError } = await supabase.rpc('get_dues_totals');
      if (duesError) throw duesError;
      const duesTotals = Array.isArray(duesTotalsData) ? duesTotalsData[0] : duesTotalsData;

      // 2. Fetch live investments positions allocations
      const { data: portfolio, error: portfolioError } = await supabase.from('investment_portfolios').select('asset_class, invested_amount_ghs, current_valuation_ghs');
      if (portfolioError) throw portfolioError;
      const activePortfolio = portfolio || [];
      
      const { data: sales, error: salesError } = await supabase.from('investment_sales').select('proceeds_ghs, cost_ghs');
      if (salesError) throw salesError;

      const equitiesWorthGhs = activePortfolio.filter(p => p.asset_class === 'Equities').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const treasuriesWorthGhs = activePortfolio.filter(p => p.asset_class === 'Fixed Income').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const propertyWorthGhs = activePortfolio.filter(p => p.asset_class === 'Real Estate').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const netPortfolioValuationGhs = activePortfolio.reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const cashReserveGhs = activePortfolio.filter(p => p.asset_class === 'Cash Reserve').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      const forexWorthGhs = activePortfolio.filter(p => p.asset_class === 'Forex').reduce((s, p) => s + Number(p.current_valuation_ghs), 0);
      // Anything in a class not listed here still belongs in the total.
      const otherInvestmentsGhs = netPortfolioValuationGhs - equitiesWorthGhs - treasuriesWorthGhs - propertyWorthGhs - cashReserveGhs - forexWorthGhs;

      setNonCurrentAssets([
        { name: 'Venture & Growth Equities', amount: equitiesWorthGhs },
        { name: 'Government Treasuries / Bonds', amount: treasuriesWorthGhs },
        { name: 'Commodities & Real Estate', amount: propertyWorthGhs },
        { name: 'Cash Reserve', amount: cashReserveGhs },
        ...(forexWorthGhs !== 0 ? [{ name: 'Forex', amount: forexWorthGhs }] : []),
        ...(Math.abs(otherInvestmentsGhs) >= 0.01 ? [{ name: 'Other Investments', amount: otherInvestmentsGhs }] : [])
      ]);

            // 3. Fetch live records entries from company corporate ledgers
      const { data: corporateLedgers, error: ledgerError } = await supabase.from('company_ledgers').select('entry_type, category, amount_in_ghs');
      if (ledgerError) throw ledgerError;
      const position = getFinancialPosition(corporateLedgers || [], activePortfolio, duesTotals, sales || []);
      const { capital, owed } = position;

      setCurrentAssets([
        { name: 'Cash', amount: position.cash },
        { name: 'Member Dues Receivable', amount: position.duesReceivable }
      ]);

      setLiabilities([
        { name: 'Bank Loans / Notes', amount: owed.loans },
        { name: 'Accounts Payable', amount: owed.payables },
        { name: 'Accrued Operational Expenses', amount: owed.accrued },
        ...(owed.other !== 0 ? [{ name: 'Other Liabilities', amount: owed.other }] : []),
        { name: 'Member Dues Received in Advance', amount: position.duesInAdvance },
        ...(position.overdraft > 0 ? [{ name: 'Cash Overdrawn', amount: position.overdraft }] : [])
      ]);
      setOverdraftGhs(position.overdraft);

      setEquity([
        { name: 'Member Dues Contributions', amount: position.memberDues },
        { name: 'Paid-in Capital', amount: capital.paidIn },
        { name: 'Retained Earnings', amount: capital.retained },
        { name: 'Shareholder Funding', amount: capital.shareholder },
        ...(capital.other !== 0 ? [{ name: 'Other Capital', amount: capital.other }] : []),
        { name: 'Unrealised Investment Gain or Loss', amount: position.unrealisedGain },
        ...(Math.abs(position.realisedGain) >= 0.005 ? [{ name: 'Realised Investment Gain or Loss', amount: position.realisedGain }] : []),
        ...(position.unpaidCosts !== 0 ? [{ name: 'Costs Not Yet Paid', amount: -position.unpaidCosts }] : [])
      ]);
      return true;
    } catch (err) {
      console.error('Statement synthesis extraction aborted:', err);
      return false;
    }
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setLoadFailed(false);
    setExportFailed(false);
    const loaded = await compileInstitutionalFinancialLedgers();
    setIsGenerating(false);
    if (!loaded) {
      // Never show a statement built from missing figures.
      setLoadFailed(true);
      setGenerationDate(null);
      return;
    }
    setGenerationDate(new Date());
    setStatementReference(`BS-${Math.floor(100000 + Math.random() * 900000)}`);
  };

  const handleExportPdf = async () => {
    if (!canExport || !generationDate || !statementReference) return;
    setIsExporting(true);
    setExportFailed(false);
    try {
      // Loaded on demand, so the PDF library costs nothing until it is used.
      const { buildBalanceSheetPdf } = await import('../lib/balanceSheetPdf');
      const doc = buildBalanceSheetPdf({
        reference: statementReference,
        preparedAt: generationDate,
        currency: activeCurrency,
        ghsPerUnit: getRate(activeCurrency),
        rateDate: getRatesFetchedAt(),
        currentAssets, nonCurrentAssets, liabilities, equity, overdraftGhs,
      });
      const day = [generationDate.getFullYear(), generationDate.getMonth() + 1, generationDate.getDate()].map(part => String(part).padStart(2, '0')).join('-');
      await doc.save(`quadra-balance-sheet-${day}-${activeCurrency}.pdf`, { returnPromise: true });
    } catch (err) {
      console.error('Balance sheet PDF export failed:', err);
      setExportFailed(true);
    } finally {
      setIsExporting(false);
    }
  };

  // Convert and format value arrays dynamically on change
  const formatCurrency = (ghsAmount: number) => formatCurrencyShared(ghsAmount, activeCurrency);

    const totalAssetsGhs = currentAssets.reduce((sum, item) => sum + item.amount, 0) + nonCurrentAssets.reduce((sum, item) => sum + item.amount, 0);
  const totalLiabilitiesGhs = liabilities.reduce((sum, item) => sum + item.amount, 0);
  const totalEquityGhs = equity.reduce((sum, item) => sum + item.amount, 0);
  const totalLiabilitiesAndEquityGhs = totalLiabilitiesGhs + totalEquityGhs;
  const differenceGhs = totalAssetsGhs - totalLiabilitiesAndEquityGhs;


    return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* View Header Section */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className={`text-2xl font-bold tracking-tight ${strongText}`}>Balance sheet</h2>
          <p className="text-sm text-soft mt-1">What the company holds, set against what it owes and its equity.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 self-start xl:self-center">
          {/* Active Conversion Toggle Filter Row */}
          {generationDate && (
            <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} />
          )}
          {generationDate && canExport && (
            <button
              type="button" onClick={handleExportPdf} disabled={isExporting || isGenerating}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2 ${isDarkMode ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'}`}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" /></svg>
              {isExporting ? 'Preparing PDF...' : 'Export PDF'}
            </button>
          )}
          <button 
            onClick={handleGenerate} disabled={isGenerating}
            className="px-5 py-2.5 bg-sky-500 hover:bg-sky-600 text-white rounded-xl text-xs font-semibold shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 transform active:scale-95"
          >
            {isGenerating ? (
              <><span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />Generating...</>
            ) : (
              <><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>Generate statement</>
            )}
          </button>
        </div>
      </div>

      {loadFailed && (
        <p role="alert" className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs font-medium text-rose-500">
          Some figures could not be loaded, so no statement was produced. Check your connection and try again.
        </p>
      )}

      {exportFailed && (
        <p role="alert" className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs font-medium text-rose-500">
          The PDF could not be created. Refresh the page and try again.
        </p>
      )}

      {generationDate ? (
        <div className="space-y-6 animate-fade-in">
          
          {/* Metadata Compliance Bar */}
          <div className={`p-4 rounded-xl border flex items-center justify-between text-xs ${containerBg}`}>
            <span className="text-slate-400">Statement Reference: <span className={`font-mono ${strongText}`}>{statementReference}</span></span>
            <span className="text-slate-400">Compiled Status: <span className="text-emerald-400 font-medium">{generationDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></span>
          </div>

          {/* Core Balance Sheet Matrix Document layout container */}
          <div className={`p-6 md:p-8 rounded-3xl border space-y-8 ${containerBg}`}>
            <div className={`text-center border-b ${dividerBorder} pb-6`}>
              <h3 className={`text-base font-bold tracking-tight ${strongText}`}>Statement of financial position</h3>
              <p className="text-2xs text-slate-500 mt-1">Values computed in real-time across company asset registers.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
              
              {/* LEFT COLUMN: ASSETS REGISTER */}
              <div className="space-y-4">
                <h4 className={`text-xs font-black text-sky-400 border-b ${dividerBorder} pb-1`}>1. Assets</h4>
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
                  <span className={strongText}>Total assets</span><span className="text-sky-400 font-black">{formatCurrency(totalAssetsGhs)}</span>
                </div>
              </div>

              {/* RIGHT COLUMN: LIABILITIES & EQUITY REGISTERS */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <h4 className={`text-xs font-black text-rose-400 border-b ${dividerBorder} pb-1`}>2. Liabilities</h4>
                  {liabilities.map((item, idx) => (
                    <div key={idx} className={`flex justify-between text-xs py-2 pl-3 border-b ${rowBorder}`}><span className={bodyText}>{item.name}</span><span className={`font-medium ${strongText}`}>{formatCurrency(item.amount)}</span></div>
                  ))}
                  <div className="flex justify-between text-2xs font-bold text-slate-400 p-2 text-right"><span>Total Obligations:</span><span className={bodyText}>{formatCurrency(totalLiabilitiesGhs)}</span></div>
                </div>
                <div className="space-y-2 pt-2">
                  <h4 className={`text-xs font-black text-indigo-400 border-b ${dividerBorder} pb-1`}>3. Capital & Shareholder Equity</h4>
                  {equity.map((item, idx) => (
                    <div key={idx} className={`flex justify-between text-xs py-2 pl-3 border-b ${rowBorder}`}><span className={bodyText}>{item.name}</span><span className={`font-medium ${strongText}`}>{formatCurrency(item.amount)}</span></div>
                  ))}
                </div>
                <div className={`flex justify-between text-xs font-bold bg-slate-500/5 p-3 rounded-xl border ${dividerBorder} mt-4`}>
                  <span className={strongText}>Total liabilities and equity</span><span className="text-indigo-400 font-black">{formatCurrency(totalLiabilitiesAndEquityGhs)}</span>
                </div>
              </div>

            </div>

            {overdraftGhs > 0 && (
              <p role="status" className="text-center text-xs text-amber-500 font-semibold bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl">
                Investments cost {formatCurrency(overdraftGhs)} more than the cash recorded. Add the capital or loan that paid for them.
              </p>
            )}

            {/* Equilibrium Verification Tag Alert */}
            {Math.abs(differenceGhs) < 1 ? (
              <div className={`pt-6 border-t ${dividerBorder} text-center text-xs text-emerald-400 font-semibold flex items-center justify-center gap-1.5 bg-emerald-500/5 p-3 rounded-xl`}>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Balanced at {formatCurrency(totalAssetsGhs)}
              </div>
            ) : (
              <div role="status" className="text-center text-xs text-amber-500 font-semibold bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl">
                This statement does not balance. Assets are {formatCurrency(Math.abs(differenceGhs))} {differenceGhs > 0 ? 'more' : 'less'} than liabilities and equity.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Empty State */
        <div className={`p-16 text-center rounded-3xl border border-dashed ${isDarkMode ? 'border-slate-700/60' : 'border-slate-300'} ${containerBg}`}>
          <div className="w-12 h-12 rounded-2xl bg-indigo-600/10 text-indigo-400 flex items-center justify-center mx-auto mb-4"><svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg></div>
          <h3 className={`text-base font-bold ${strongText}`}>No statement yet</h3>
        </div>
      )}
    </div>
  );
}
