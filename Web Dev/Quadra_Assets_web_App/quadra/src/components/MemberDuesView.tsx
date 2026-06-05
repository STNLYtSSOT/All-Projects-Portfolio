import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

interface MemberDuesViewProps {
  isDarkMode: boolean;
  activeCurrency: 'GHS' | 'USD' | 'EUR' | 'GBP';
  setActiveCurrency: (curr: 'GHS' | 'USD' | 'EUR' | 'GBP') => void;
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
}

const EXCHANGE_RATES: Record<'GHS' | 'USD' | 'EUR' | 'GBP', number> = {
  GHS: 1.0,    // Ghana Cedi Base Reference
  USD: 15.10,  // 1 USD = 15.10 GHS
  EUR: 16.35,  // 1 EUR = 16.35 GHS
  GBP: 19.20   // 1 GBP = 19.20 GHS
};

const CURRENCY_SYMBOLS = { GHS: 'GH₵', USD: '$', EUR: '€', GBP: '£' };

export default function MemberDuesView({ isDarkMode, activeCurrency, setActiveCurrency }: MemberDuesViewProps) {
  //const [activeCurrency, setActiveCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('GHS'); // Default to Ghana Cedis
  const [membersList, setMembersList] = useState<AggregatedMemberRow[]>([]);
  const [baseRequiredGhs, setBaseRequiredGhs] = useState<number>(200);
  const [isEditingConfig, setIsEditingConfig] = useState(false);
  const [newConfigAmount, setNewConfigAmount] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  const inputBgStyle = `px-3 py-1.5 text-xs rounded-xl border focus:outline-hidden bg-[#161C2A] text-white border-slate-800 ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`;

  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [payAmountGhs, setPayAmountGhs] = useState('');
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);

  useEffect(() => {
    const downloadFinancialDirectoryData = async () => {
      try {
        setIsLoading(true);
        // Step A: Fetch base required subscription configuration amount
        const { data: configData } = await supabase.from('dues_configurations').select('*').limit(1);
        if (configData && configData.length > 0) {
          setBaseRequiredGhs(Number(configData[0].base_required_amount_ghs));
          setNewConfigAmount(configData[0].base_required_amount_ghs.toString());
        }

        // Step B: Fetch active profiles directory
        const { data: profiles } = await supabase.from('profiles').select('id, full_name, email, corporate_role');
        // Step C: Fetch cumulative payments ledger entries
        const { data: payments } = await supabase.from('member_dues_ledgers').select('*');

        if (profiles) {
          const processed: AggregatedMemberRow[] = profiles.map(user => {
            const userPayments = (payments || []).filter(p => p.user_id === user.id);
            const totalPaidForUser = userPayments.reduce((sum, p) => sum + Number(p.amount_paid_ghs), 0);
            
            // Hardcoded total dues threshold: 3 months total configuration limit as per your company sample documents
            const totalRequiredForUser = (baseRequiredGhs || 200) * 3; 

            let complianceStatus: 'Paid' | 'Partial' | 'Unpaid' = 'Unpaid';
            if (totalPaidForUser >= totalRequiredForUser) complianceStatus = 'Paid';
            else if (totalPaidForUser > 0) complianceStatus = 'Partial';

            const lastEntryDate = userPayments.length > 0 
              ? new Date(userPayments[userPayments.length - 1].created_at).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' }) 
              : '—';

            return {
              id: user.id,
              name: user.full_name || 'Incomplete Account',
              email: user.email || 'no_email@company.com',
              role: user.corporate_role || 'Staff Member',
              amountDueGhs: totalRequiredForUser,
              amountPaidGhs: totalPaidForUser,
              status: complianceStatus,
              lastPaymentDate: lastEntryDate
            };
          });
          setMembersList(processed);
        }
      } catch (err) {
        console.error('Failed aggregating compliance dashboards data:', err);
      } finally {
        setIsLoading(false);
      }
    };
    downloadFinancialDirectoryData();
  }, [refreshTrigger, baseRequiredGhs]);

  
  
    const handleUpdateDuesConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedValue = parseFloat(newConfigAmount);
    if (isNaN(parsedValue) || parsedValue <= 0) return;

    try {
      const { data: activeConfig } = await supabase.from('dues_configurations').select('id').limit(1);
      if (activeConfig && activeConfig.length > 0) {
        const { error } = await supabase
          .from('dues_configurations')
          .update({ base_required_amount_ghs: parsedValue, updated_at: new Date().toISOString() })
          .eq('id', activeConfig[0].id);
        if (error) throw error;
        setBaseRequiredGhs(parsedValue);
        setIsEditingConfig(false);
        setRefreshTrigger(prev => prev + 1);
      }
    } catch (err) {
      console.error('Failed modifying base workspace dues boundaries:', err);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(payAmountGhs);
    if (!selectedUserId || isNaN(parsedAmount) || parsedAmount <= 0) return;

    try {
      setIsSubmittingPay(true);
      const { error } = await supabase
        .from('member_dues_ledgers')
        .insert({
          user_id: selectedUserId,
          amount_paid_ghs: parsedAmount,
          created_at: new Date().toISOString()
        });

      if (error) throw error;
      setPayAmountGhs('');
      setShowPayModal(false);
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error('Failed processing membership ledger entry:', err);
      alert('Error inserting transaction token.');
    } finally {
      setIsSubmittingPay(false);
    }
  };

  // Convert GHS numbers to currently selected conversion toggle currency
  const formatCurrencyValue = (ghsAmount: number) => {
    const converted = ghsAmount / EXCHANGE_RATES[activeCurrency];
    return `${CURRENCY_SYMBOLS[activeCurrency]}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const totalExpectedPoolGhs = membersList.reduce((acc, m) => acc + m.amountDueGhs, 0);
  const totalCollectedPoolGhs = membersList.reduce((acc, m) => acc + m.amountPaidGhs, 0);
  const totalOutstandingPoolGhs = totalExpectedPoolGhs - totalCollectedPoolGhs;

  const filteredMembers = membersList.filter(m => 
    m.name.toLowerCase().includes(searchFilter.toLowerCase()) || 
    m.email.toLowerCase().includes(searchFilter.toLowerCase())
  );


    if (isLoading) {
    return <div className="text-center py-12 text-xs text-slate-500">Recalculating institutional member compliance grids...</div>;
  }

  return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* Top Heading Module including Currency Toggles */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Member Dues Tracking</h2>
          <p className="text-xs text-slate-400 mt-0.5">Reconcile subscription contributions, monitor outstanding balances, and update payment metrics.</p>
        </div>
        
        {/* Real-time Conversion Toggle Selectors Row */}
        <div className="flex bg-[#161C2A] p-1 border border-slate-800 rounded-xl gap-0.5 self-start xl:self-center">
          {(['GHS', 'USD', 'EUR', 'GBP'] as const).map((curr) => (
            <button key={curr} type="button" onClick={() => setActiveCurrency(curr)} className={`px-2.5 py-1 text-[10px] font-black rounded-lg transition-colors cursor-pointer ${activeCurrency === curr ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>{curr}</button>
          ))}
        </div>
      </div>

      {/* Admin Subscription Baseline Config Tool Container */}
      <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${containerBg}`}>
        <div>
          <span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Base Monthly Standard Assessment Requirement</span>
          <span className="text-xs font-semibold text-slate-200">Current Base Dues Standard: <span className="text-indigo-400 font-bold">{formatCurrencyValue(baseRequiredGhs)} / month</span></span>
        </div>
        {isEditingConfig ? (
          <form onSubmit={handleUpdateDuesConfig} className="flex gap-2 items-center">
            <input type="number" value={newConfigAmount} onChange={(e) => setNewConfigAmount(e.target.value)} className={inputBgStyle} style={{ width: '80px' }} required />
            <button type="submit" className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-lg cursor-pointer">Save</button>
            <button type="button" onClick={() => setIsEditingConfig(false)} className="px-3 py-1.5 bg-slate-800 text-slate-400 text-[10px] font-bold rounded-lg cursor-pointer">Cancel</button>
          </form>
        ) : (
          <button onClick={() => setIsEditingConfig(true)} className="px-3 py-1.5 bg-indigo-600/10 text-indigo-400 hover:bg-indigo-600 hover:text-white text-[10px] font-bold rounded-lg transition-colors cursor-pointer">⚙ Adjust Base Dues</button>
        )}
      </div>

      {/* Financial Summary Stats Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Total Collected</p>
          <p className="text-2xl font-bold mt-2 tracking-tight text-emerald-500">{formatCurrencyValue(totalCollectedPoolGhs)}</p>
          <p className="text-[10px] text-slate-400 mt-1">Live confirmed platform inflows</p>
        </div>
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Outstanding Balances</p>
          <p className="text-2xl font-bold mt-2 tracking-tight text-rose-500">{formatCurrencyValue(totalOutstandingPoolGhs)}</p>
          <p className="text-[10px] text-slate-400 mt-1">Dues currently uncollected</p>
        </div>
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-medium text-slate-400">Total Expected Pool</p>
          <p className="text-2xl font-bold mt-2 tracking-tight text-white">{formatCurrencyValue(totalExpectedPoolGhs)}</p>
          <p className="text-[10px] text-slate-400 mt-1">100% compliance target matrix</p>
        </div>
      </div>

      {/* Main Members Tracking Ledger Table Container */}
      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
          <h3 className="text-sm font-bold text-white">Dues Compliance Records</h3>
          <div className="flex gap-2 w-full sm:w-auto">
            <input 
              type="text" 
              placeholder="Search member by name or email..." 
              value={searchFilter} 
              onChange={(e) => setSearchFilter(e.target.value)} 
              className={inputBgStyle} 
              style={{ width: '100%', maxWidth: '260px' }} 
            />
            <button 
              type="button" 
              onClick={() => setShowPayModal(true)} 
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-xl transition-colors cursor-pointer shrink-0"
            >
              + Log Payment
            </button>
          </div>
        </div>
      
      </div>

        {/* Desktop View Table Interface Layout */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <th className="pb-3 pl-2">Member</th>
                <th className="pb-3">Role</th>
                <th className="pb-3">Required Due</th>
                <th className="pb-3">Amount Paid</th>
                <th className="pb-3">Status</th>
                <th className="pb-3 pr-2 text-right">Last Action Date</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
              {filteredMembers.map((member) => (
                <tr key={member.id} className="hover:bg-slate-500/5 transition-colors group">
                  <td className="py-3.5 pl-2">
                    <div className={`font-semibold text-xs ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{member.name}</div>
                    <div className="text-[10px] text-slate-400">{member.email}</div>
                  </td>
                  <td className="py-3.5 text-slate-400 text-xs">{member.role}</td>
                  <td className="py-3.5 font-medium text-xs text-slate-300">{formatCurrencyValue(member.amountDueGhs)}</td>
                  <td className={`py-3.5 font-bold text-xs ${member.status === 'Paid' ? 'text-emerald-500' : member.status === 'Partial' ? 'text-amber-500' : 'text-slate-500'}`}>{formatCurrencyValue(member.amountPaidGhs)}</td>
                  <td className="py-3.5">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${member.status === 'Paid' && 'bg-emerald-500/10 text-emerald-400'} ${member.status === 'Partial' && 'bg-amber-500/10 text-amber-400'} ${member.status === 'Unpaid' && 'bg-rose-500/10 text-rose-400'}`}>
                      <span className={`w-1 h-1 rounded-full ${member.status === 'Paid' && 'bg-emerald-400'} ${member.status === 'Partial' && 'bg-amber-400'} ${member.status === 'Unpaid' && 'bg-rose-400'}`} />
                      {member.status}
                    </span>
                  </td>
                  <td className="py-3.5 pr-2 text-right text-slate-400 text-xs">{member.lastPaymentDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile View Stacked Blocks List Layout Container */}
        <div className="block md:hidden space-y-3">
          {filteredMembers.map((member) => (
            <div key={member.id} className={`p-4 rounded-xl border flex flex-col gap-2.5 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h4 className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{member.name}</h4>
                  <p className="text-[9px] text-slate-400">{member.email}</p>
                </div>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold ${member.status === 'Paid' && 'bg-emerald-500/10 text-emerald-400'} ${member.status === 'Partial' && 'bg-amber-500/10 text-amber-400'} ${member.status === 'Unpaid' && 'bg-rose-500/10 text-rose-400'}`}>{member.status}</span>
              </div>
              <div className={`grid grid-cols-3 gap-2 pt-2 border-t text-[11px] ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Required</span>
                  <span className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>{formatCurrencyValue(member.amountDueGhs)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Paid</span>
                  <span className={`font-bold ${member.status === 'Paid' ? 'text-emerald-500' : member.status === 'Partial' ? 'text-amber-500' : 'text-slate-400'}`}>{formatCurrencyValue(member.amountPaidGhs)}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Last Payment</span>
                  <span className="text-slate-400 text-[10px]">{member.lastPaymentDate}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        
        {/* Dynamic Modal Overlay Component */}
        {showPayModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowPayModal(false)}>
            <form onSubmit={handleRecordPayment} className={`w-full max-w-sm p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
              <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Log Dues Contribution</h3>
              <div className="space-y-3">
                <select value={selectedUserId} onChange={e => setSelectedUserId(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                  <option value="">Select Target Member...</option>
                  {membersList.map(m => <option key={m.id} value={m.id}>{m.name} (@{m.email})</option>)}
                </select>
                <input type="number" step="any" placeholder="Amount Paid in GHS (e.g., 200)" value={payAmountGhs} onChange={e => setPayAmountGhs(e.target.value)} className={`${inputBgStyle} w-full py-2`} required />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowPayModal(false)} className="px-3 py-1.5 bg-slate-800 text-slate-400 text-[10px] font-bold rounded-xl cursor-pointer">Cancel</button>
                <button type="submit" disabled={isSubmittingPay} className="px-4 py-1.5 bg-emerald-600 text-white text-[10px] font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isSubmittingPay ? 'Saving...' : 'Confirm Transaction'}</button>
              </div>
            </form>
          </div>
        )}

      </div>
    
    

  );
}
