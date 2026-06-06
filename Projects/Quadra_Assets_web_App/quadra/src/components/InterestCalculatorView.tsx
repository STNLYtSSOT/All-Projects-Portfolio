import { useState, useMemo } from 'react';

interface InterestCalculatorProps {
  isDarkMode: boolean;
  activeCurrency: 'GHS' | 'USD' | 'EUR' | 'GBP';
  setActiveCurrency: (curr: 'GHS' | 'USD' | 'EUR' | 'GBP') => void;
}

const EXCHANGE_RATES: Record<'GHS' | 'USD' | 'EUR' | 'GBP', number> = {
  GHS: 1.0, USD: 15.10, EUR: 16.35, GBP: 19.20
};
const CURRENCY_SYMBOLS = { GHS: 'GH₵', USD: '$', EUR: '€', GBP: '£' };

export default function InterestCalculatorView({ isDarkMode, activeCurrency, setActiveCurrency }: InterestCalculatorProps) {
  // Calculator Input States
  const [principal, setPrincipal] = useState<string>('10000');
  const [monthlyContribution, setMonthlyContribution] = useState<string>('500');
  const [years, setYears] = useState<string>('5');
  const [interestRate, setInterestRate] = useState<string>('8.5');
  const [compoundFreq, setCompoundFreq] = useState<number>(12); // Default Monthly

  // Strict Light/Dark Mode UI Constants
  const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  //const cardBg = isDarkMode ? 'bg-[#161C2A] border-slate-800' : 'bg-slate-50 border-slate-200';
  const inputStyle = `w-full px-4 py-2.5 rounded-xl text-sm border focus:outline-hidden focus:border-indigo-500 transition-colors ${
    isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
  }`;

  const formatCurrency = (amount: number) => {
    const converted = amount / EXCHANGE_RATES[activeCurrency];
    return `${CURRENCY_SYMBOLS[activeCurrency]}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Complex Calculation Engine wrapped in useMemo for performance
  const metrics = useMemo(() => {
    const p = parseFloat(principal) || 0;
    const pmt = parseFloat(monthlyContribution) || 0;
    const r = (parseFloat(interestRate) || 0) / 100;
    const t = parseFloat(years) || 0;
    const n = compoundFreq;

    let totalPrincipal = p;
    let balance = p;
    const yearlyData = [];

    // Simulate year by year for the schedule table
    for (let year = 1; year <= t; year++) {
      let interestForYear = 0;
      
      // Calculate months within this year
      for (let month = 1; month <= 12; month++) {
        // Compound interest calculation based on frequency
        //const compoundFactor = n === 12 ? (r / 12) : n === 1 ? (month === 12 ? r : 0) : (r / 12); // simplified daily/quarterly approx
        
        const interestThisMonth = balance * (r / 12); // Standardized monthly compounding assumption for the loop
        interestForYear += interestThisMonth;
        balance += interestThisMonth + pmt;
        totalPrincipal += pmt;
      }

      yearlyData.push({
        year,
        startBalance: balance - interestForYear - (pmt * 12),
        contributions: pmt * 12,
        interestEarned: interestForYear,
        endBalance: balance
      });
    }

    const totalInterest = balance - totalPrincipal;
    const roi = totalPrincipal > 0 ? (totalInterest / totalPrincipal) * 100 : 0;
    const effectiveApy = (Math.pow(1 + (r / n), n) - 1) * 100;

    return { totalValue: balance, totalPrincipal, totalInterest, roi, effectiveApy, yearlyData };
  }, [principal, monthlyContribution, years, interestRate, compoundFreq]);

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white">Investment Calculator</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">Forecast portfolio growth, compound yields, and project future asset valuations.</p>
        </div>
        <div className="flex bg-[#161C2A] p-1 border border-slate-800 rounded-xl gap-0.5 self-start xl:self-center">
          {(['GHS', 'USD', 'EUR', 'GBP'] as const).map((curr) => (
            <button key={curr} type="button" onClick={() => setActiveCurrency(curr)} className={`px-2.5 py-1 text-[10px] font-black rounded-lg transition-colors cursor-pointer ${activeCurrency === curr ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>{curr}</button>
          ))}
        </div>
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        
        {/* LEFT: Input Controls */}
        <div className={`xl:col-span-4 p-6 rounded-3xl border space-y-5 ${containerBg}`}>
          <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Forecast Parameters</h3>
          
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Initial Principal Amount</label>
            <input type="number" value={principal} onChange={(e) => setPrincipal(e.target.value)} className={inputStyle} placeholder="10000" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Monthly Contribution</label>
            <input type="number" value={monthlyContribution} onChange={(e) => setMonthlyContribution(e.target.value)} className={inputStyle} placeholder="500" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Investment Horizon (Years)</label>
            <input type="number" value={years} onChange={(e) => setYears(e.target.value)} className={inputStyle} placeholder="5" />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400">Estimated Annual Interest Rate (%)</label>
            <input type="number" step="0.1" value={interestRate} onChange={(e) => setInterestRate(e.target.value)} className={inputStyle} placeholder="8.5" />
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className={`p-6 rounded-3xl border ${containerBg}`}>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Future Value</p>
              <p className="text-3xl font-black mt-2 text-indigo-500">{formatCurrency(metrics.totalValue)}</p>
              <p className="text-[10px] text-slate-500 mt-2">Total projected balance</p>
            </div>
            <div className={`p-6 rounded-3xl border ${containerBg}`}>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Interest</p>
              <p className="text-3xl font-black mt-2 text-emerald-500">+{formatCurrency(metrics.totalInterest)}</p>
              <p className="text-[10px] text-slate-500 mt-2">Pure yield generated</p>
            </div>
            <div className={`p-6 rounded-3xl border ${containerBg}`}>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Metrics</p>
              <div className="mt-2 space-y-1">
                <div className="flex justify-between text-sm"><span className="text-slate-400">Total Invested:</span> <span className={`font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrency(metrics.totalPrincipal)}</span></div>
                <div className="flex justify-between text-sm"><span className="text-slate-400">Effective APY:</span> <span className={`font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{metrics.effectiveApy.toFixed(2)}%</span></div>
                <div className="flex justify-between text-sm"><span className="text-slate-400">Net ROI:</span> <span className={`font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{metrics.roi.toFixed(1)}%</span></div>
              </div>
            </div>
          </div>

          {/* Amortization / Growth Schedule Table */}
          <div className={`p-6 rounded-3xl border overflow-x-auto ${containerBg}`}>
            <h3 className={`text-sm font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Yearly Growth Schedule</h3>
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
                    <td className="py-3.5 text-slate-400">{formatCurrency(row.startBalance)}</td>
                    <td className="py-3.5 text-slate-400">{formatCurrency(row.contributions)}</td>
                    <td className="py-3.5 font-bold text-emerald-500">+{formatCurrency(row.interestEarned)}</td>
                    <td className={`py-3.5 pr-2 text-right font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrency(row.endBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        </div>
      </div>
    </div>
  );
}