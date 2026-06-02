interface DashboardProps {
  isDarkMode: boolean;
}

export default function DashboardView({ isDarkMode }: DashboardProps) {
  const stats = [
    { title: 'Total Assets', value: '$842,400', desc: '12% more than last month' },
    { title: 'Total Liabilities', value: '$124,900', desc: '4% decrease since Q3' },
    { title: 'Income Inflow', value: '$89,400', desc: '21% more than last month' },
    { title: 'Portfolio Value', value: '$2,150,000', desc: 'Active growth tracking' },
  ];

  const transactions = [
    { name: 'Cy Ganderton', date: 'Feb 2nd', amount: '180 USD', up: true },
    { name: 'Hart Hagerty', date: 'Sep 2nd', amount: '250 USD', up: true },
    { name: 'Jim Hagerty', date: 'Sep 2nd', amount: '250 USD', up: true },
    { name: 'Sarah Mitchell', date: 'Sep 2nd', amount: '250 USD', up: false },
  ];

  return (
    <div className="space-y-6 text-left">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Dashboard Overview</h2>
        <p className="text-xs text-slate-400">Live operational financial track metrics across company components.</p>
      </div>

      {/* Grid containing the 4 primary operational metric cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((item, idx) => (
          <div key={idx} className={`p-6 rounded-2xl border ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
            <p className="text-xs font-medium text-slate-400">{item.title}</p>
            <p className="text-2xl font-bold mt-2 tracking-tight">{item.value}</p>
            <p className="text-[10px] text-emerald-500 mt-1">{item.desc}</p>
          </div>
        ))}
      </div>

      {/* Grid container splitting transactions and charts logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Side: Recent Transactions Stream Panel */}
        <div className={`lg:col-span-7 p-6 rounded-2xl border ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
          <h3 className="text-sm font-bold mb-4">Recent Dues / Transactions</h3>
          <div className="space-y-3">
            {transactions.map((t, i) => (
              <div key={i} className={`flex items-center justify-between p-3 rounded-xl ${isDarkMode ? 'bg-[#161C2A]' : 'bg-slate-50'}`}>
                <div>
                  <p className="text-xs font-semibold">{t.name}</p>
                  <p className="text-[10px] text-slate-400">{t.date}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold">{t.amount}</span>
                  <span className={`text-[10px] ${t.up ? 'text-emerald-500' : 'text-rose-500'}`}>{t.up ? '↗' : '↘'}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Side: Performance Analytics Layout Visual Box */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-indigo-600 text-white flex flex-col justify-between min-h-62.5 shadow-lg shadow-indigo-600/10">
          <div>
            <p className="text-2xl font-black tracking-tight">21,500 USD</p>
            <p className="text-xs font-medium opacity-80 mt-1">Portfolio revenue metrics report →</p>
          </div>
          {/* Simulated inline data graph bars layout */}
          <div className="flex items-end gap-1.5 h-28 pt-4">
            {[40, 25, 55, 70, 45, 90, 60, 85, 30, 65, 50, 75].map((h, i) => (
              <div key={i} style={{ height: `${h}%` }} className="flex-1 bg-white/20 rounded-t-xs hover:bg-white/40 transition-colors" />
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
