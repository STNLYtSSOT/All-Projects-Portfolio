import { useState, useMemo } from 'react';
import { type CurrencyCode, formatCurrency } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import { getContainerBg, getInputStyle } from '../lib/theme';

interface InterestCalculatorProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
}

export default function InterestCalculatorView({ isDarkMode, activeCurrency, setActiveCurrency }: InterestCalculatorProps) {
  // Calculator Input States
  const [principal, setPrincipal] = useState<string>('10000');
  const [monthlyContribution, setMonthlyContribution] = useState<string>('500');
  const [years, setYears] = useState<string>('5');
  const [interestRate, setInterestRate] = useState<string>('8.5');
  const [compoundFreq, setCompoundFreq] = useState<number>(12); // Default Monthly

  // Strict Light/Dark Mode UI Constants
  const containerBg = getContainerBg(isDarkMode);
  const inputStyle = getInputStyle(isDarkMode);

  const formatCurrencyDisplay = (amount: number) => formatCurrency(amount, activeCurrency);

  // Calculation engine wrapped in useMemo for performance
  const metrics = useMemo(() => {
    const p = Math.max(0, parseFloat(principal) || 0);
    const pmt = Math.max(0, parseFloat(monthlyContribution) || 0);
    const r = Math.max(0, (parseFloat(interestRate) || 0) / 100);
    // Whole years only, capped so a typo can't freeze the page
    const t = Math.min(Math.max(0, Math.floor(parseFloat(years) || 0)), 100);
    const n = compoundFreq;

    // Effective annual yield for the chosen compounding frequency.
    const effectiveAnnualRate = Math.pow(1 + r / n, n) - 1;

    // Equivalent monthly growth rate. Chaining 12 of these gives exactly the
    // effective annual yield, so the schedule, totals and APY all agree.
    // For monthly compounding (n = 12) this is simply r / 12.
    const monthlyRate = Math.pow(1 + r / n, n / 12) - 1;

    let balance = p;
    let totalPrincipal = p;
    const yearlyData = [];

    for (let year = 1; year <= t; year++) {
      const startBalance = balance;
      let interestForYear = 0;

      for (let month = 1; month <= 12; month++) {
        const interestThisMonth = balance * monthlyRate;
        interestForYear += interestThisMonth;
        // Interest accrues on the existing balance, then the contribution is added at month end
        balance += interestThisMonth + pmt;
        totalPrincipal += pmt;
      }

      yearlyData.push({
        year,
        startBalance,
        contributions: pmt * 12,
        interestEarned: interestForYear,
        endBalance: balance,
      });
    }

    const totalInterest = balance - totalPrincipal;
    const roi = totalPrincipal > 0 ? (totalInterest / totalPrincipal) * 100 : 0;
    const effectiveApy = effectiveAnnualRate * 100;

    return { totalValue: balance, totalPrincipal, totalInterest, roi, effectiveApy, yearlyData };
  }, [principal, monthlyContribution, years, interestRate, compoundFreq]);

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Investment Calculator</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">Forecast portfolio growth, compound yields, and project future asset valuations.</p>
        </div>
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start xl:self-center" />
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">

        {/* LEFT: Input Controls */}
        <div className={`xl:col-span-4 p-6 rounded-3xl border space-y-5 ${containerBg}`}>
          <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Forecast Parameters</h3>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Initial Principal Amount</label>
            <input type="number" min="0" value={principal} onChange={(e) => setPrincipal(e.target.value)} className={inputStyle} placeholder="10000" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Monthly Contribution</label>
            <input type="number" min="0" value={monthlyContribution} onChange={(e) => setMonthlyContribution(e.target.value)} className={inputStyle} placeholder="500" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Investment Horizon (Years)</label>
            <input type="number" min="0" max="100" value={years} onChange={(e) => setYears(e.target.value)} className={inputStyle} placeholder="5" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Estimated Annual Interest Rate (%)</label>
            <input type="number" min="0" step="0.1" value={interestRate} onChange={(e) => setInterestRate(e.target.value)} className={inputStyle} placeholder="8.5" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Compound Frequency</label>
            <select value={compoundFreq} onChange={(e) => setCompoundFreq(Number(e.target.value))} className={inputStyle}>
              <option value={365}>Daily</option>
              <option value={12}>Monthly</option>
              <option value={4}>Quarterly</option>
              <option value={1}>Annually</option>
            </select>
          </div>
        </div>

        {/* RIGHT: Results & Analytics */}
        <div className="xl:col-span-8 space-y-6">

          {/* Hero Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-4">
            <div className={`min-w-0 p-6 rounded-3xl border ${containerBg}`}>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Future Value</p>
              <p className="text-2xl lg:text-[1.65rem] font-black mt-2 text-indigo-500 wrap-break-word leading-tight">
                {formatCurrencyDisplay(metrics.totalValue)}
              </p>
              <p className="text-[10px] text-slate-500 mt-2">Total projected balance</p>
            </div>

            <div className={`min-w-0 p-6 rounded-3xl border ${containerBg}`}>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Interest</p>
              <p className="text-2xl lg:text-[1.65rem] font-black mt-2 text-emerald-500 wrap-break-word leading-tight">
                +{formatCurrencyDisplay(metrics.totalInterest)}
              </p>
              <p className="text-[10px] text-slate-500 mt-2">Pure yield generated</p>
            </div>

            <div className={`min-w-0 p-6 rounded-3xl border sm:col-span-2 2xl:col-span-1 ${containerBg}`}>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Metrics</p>
              <div className="mt-2 space-y-1.5">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-400 shrink-0">Total Invested:</span>
                  <span className={`font-bold text-right wrap-break-word min-w-0 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrencyDisplay(metrics.totalPrincipal)}</span>
                </div>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-400 shrink-0">Effective APY:</span>
                  <span className={`font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{metrics.effectiveApy.toFixed(2)}%</span>
                </div>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-400 shrink-0">Net ROI:</span>
                  <span className={`font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{metrics.roi.toFixed(1)}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Growth Schedule Table */}
          <div className={`p-6 rounded-3xl border overflow-x-auto ${containerBg}`}>
            <h3 className={`text-sm font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Yearly Growth Schedule</h3>
            <div className="hidden md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                    <th className="pb-3 pl-2">Year</th>
                    <th className="pb-3">Start Balance</th>
                    <th className="pb-3">Contributions</th>
                    <th className="pb-3 text-emerald-500">Interest Earned</th>
                    <th className="pb-3 pr-2 text-right">End Balance</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
                  {metrics.yearlyData.map((row) => (
                    <tr key={row.year} className="hover:bg-slate-500/5 text-[11px] transition-colors">
                      <td className={`py-3.5 pl-2 font-bold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Year {row.year}</td>
                      <td className="py-3.5 text-slate-400">{formatCurrencyDisplay(row.startBalance)}</td>
                      <td className="py-3.5 text-slate-400">{formatCurrencyDisplay(row.contributions)}</td>
                      <td className="py-3.5 font-bold text-emerald-500">+{formatCurrencyDisplay(row.interestEarned)}</td>
                      <td className={`py-3.5 pr-2 text-right font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrencyDisplay(row.endBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone cards: one compact card per year instead of a 5-column table. */}
            <div className="md:hidden space-y-3">
              {metrics.yearlyData.map((row) => (
                <div key={row.year} className={`rounded-xl border p-4 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Year {row.year}</span>
                    <span className={`text-sm font-black text-right wrap-break-word min-w-0 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrencyDisplay(row.endBalance)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[10px]">
                    <div className="min-w-0">
                      <p className="text-slate-500">Start</p>
                      <p className="text-slate-400 wrap-break-word">{formatCurrencyDisplay(row.startBalance)}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-slate-500">Contributions</p>
                      <p className="text-slate-400 wrap-break-word">{formatCurrencyDisplay(row.contributions)}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-slate-500">Interest</p>
                      <p className="font-bold text-emerald-500 wrap-break-word">+{formatCurrencyDisplay(row.interestEarned)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
