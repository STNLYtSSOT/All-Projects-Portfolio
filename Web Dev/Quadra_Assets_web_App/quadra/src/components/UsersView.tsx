import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

interface UsersViewProps {
  isDarkMode: boolean;
}

interface DBProfileMember {
  id: string;
  full_name: string | null;
  username: string | null;
  corporate_role: string | null;
  department: string | null;
  permission_tier: string | null;
  operational_status: string | null;
  avatar_initials: string | null;
  avatar_url: string | null;
}

export default function UsersView({ isDarkMode }: UsersViewProps) {
  const [members, setMembers] = useState<DBProfileMember[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  //const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  //const itemBg = isDarkMode ? 'bg-[#161C2A] text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200';

  useEffect(() => {
    const downloadUserDirectory = async () => {
      try {
        setIsLoading(true);
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, username, corporate_role, department, permission_tier, operational_status, avatar_initials, avatar_url')
          .order('full_name', { ascending: true });

        if (data && !error) setMembers(data);
      } catch (err) {
        console.error('Directory sync loader failure:', err);
      } finally {
        setIsLoading(false);
      }
    };
    downloadUserDirectory();
  }, []);

   // Filter logic checking both full name strings and user @handles simultaneously
  const filteredUsers = members.filter(user => {
    const matchString = `${user.full_name || ''} ${user.username || ''}`.toLowerCase();
    return matchString.includes(searchFilter.toLowerCase());
  });

  const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  const itemBg = isDarkMode ? 'bg-[#161C2A] text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200';

  if (isLoading) {
    return <div className="text-center py-12 text-xs text-slate-500">Syncing active institutional user registry directories...</div>;
  }

  return (
    <div className="space-y-6 text-left animate-fade-in">
      
         {/* View Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">User Directories</h2>
          <p className="text-xs text-slate-400 mt-0.5">Manage institutional member access control levels, departments, and workspace privileges.</p>
        </div>
        <button className="sm:self-start px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center gap-1.5 self-end opacity-50 cursor-not-allowed">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7-7H5" /></svg>
          Invite User
        </button>
      </div>

      {/* Main Grid Card Directory Layout */}
      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <h3 className="text-sm font-bold">Workspace Access Logs</h3>
          <input 
            type="text" 
            placeholder="Filter members by name or handle..." 
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className={`px-3 py-1.5 rounded-lg text-xs bg-[#161C2A] border border-slate-800 text-white placeholder-slate-500 focus:outline-hidden focus:border-indigo-500 transition-colors w-full sm:w-64 ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}
          />
        </div>

        {/* Desktop View Table Interface Layout */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <th className="pb-3 pl-2">Member Profile</th>
                <th className="pb-3">Department</th>
                <th className="pb-3">Permission Tier</th>
                <th className="pb-3">Operational Status</th>
                <th className="pb-3 pr-2 text-right">Info</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
              {filteredUsers.map((member) => (
                <tr key={member.id} className="hover:bg-slate-500/5 transition-colors group">
                  <td className="py-3.5 pl-2 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-linear-to-tr from-indigo-500 to-sky-400 flex items-center justify-center text-xs font-bold text-white shrink-0 overflow-hidden shadow-xs">
                      {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
                    </div>
                    <div>
                      <div className={`font-semibold transition-colors ${isDarkMode ? 'text-slate-200 group-hover:text-white' : 'text-slate-800 group-hover:text-slate-900'}`}>{member.full_name || 'Incomplete Account'}</div>
                      <div className="text-[10px] text-slate-500 font-medium">@{member.username || 'no_handle'}</div>
                    </div>
                  </td>
                  <td className="py-3.5">
                    <div className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>{member.corporate_role || 'Staff Member'}</div>
                    <div className="text-[10px] text-slate-500">{member.department || 'Administration'}</div>
                  </td>
                  <td className="py-3.5">
                    <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${itemBg}`}>
                      {member.permission_tier || 'Viewer'}
                    </span>
                  </td>
                  <td className="py-3.5">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${member.operational_status === 'Active' ? 'bg-emerald-500/10 text-emerald-400' : member.operational_status === 'Invited' ? 'bg-sky-500/10 text-sky-400' : 'bg-rose-500/10 text-rose-400'}`}>
                      <span className={`w-1 h-1 rounded-full ${member.operational_status === 'Active' ? 'bg-emerald-400' : member.operational_status === 'Invited' ? 'bg-sky-400' : 'bg-rose-400'}`} />
                      {member.operational_status || 'Active'}
                    </span>
                  </td>
                  <td className="py-3.5 pr-2 text-right">
                    <span className="text-[10px] font-medium text-slate-500 group-hover:text-slate-400 transition-colors">Verified ✔</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

        </div>

           {/* Mobile View Stacked Blocks List Layout Container */}
        <div className="block md:hidden space-y-3">
          {filteredUsers.map((member) => (
            <div key={member.id} className={`p-4 rounded-xl border flex flex-col gap-3 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-linear-to-tr from-indigo-500 to-sky-400 flex items-center justify-center text-xs font-bold text-white overflow-hidden shadow-xs">
                    {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
                  </div>
                  <div>
                    <h4 className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{member.full_name || 'Incomplete Account'}</h4>
                    <p className="text-[10px] text-slate-500">@{member.username || 'no_handle'}</p>
                  </div>
                </div>
                <span className="text-[10px] text-slate-500">Verified ✔</span>
              </div>
              <div className={`grid grid-cols-2 gap-2 pt-2 border-t text-[11px] ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Role / Dept</span>
                  <span className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>{member.corporate_role || 'Staff Member'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Status</span>
                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold mt-0.5 ${member.operational_status === 'Active' ? 'bg-emerald-500/10 text-emerald-400' : member.operational_status === 'Invited' ? 'bg-sky-500/10 text-sky-400' : 'bg-rose-500/10 text-rose-400'}`}>{member.operational_status || 'Active'}</span>
                </div>
              </div>
            </div>
          
          ))}
        </div>


      </div>

    </div>
  );
}
