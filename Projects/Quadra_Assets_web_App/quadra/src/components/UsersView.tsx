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
  const [refresh, setRefresh] = useState(0);

  // Modal States for Approval Switch
  const [editingUser, setEditingUser] = useState<DBProfileMember | null>(null);
  const [editStatus, setEditStatus] = useState('');
  const [editTier, setEditTier] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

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
  }, [refresh]);

  const filteredUsers = members.filter(user => {
    const matchString = `${user.full_name || ''} ${user.username || ''}`.toLowerCase();
    return matchString.includes(searchFilter.toLowerCase());
  });

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      setIsUpdating(true);
      const { error } = await supabase.from('profiles').update({
        operational_status: editStatus,
        permission_tier: editTier
      }).eq('id', editingUser.id);
      
      if (error) throw error;
      setEditingUser(null);
      setRefresh(p => p + 1);
    } catch (err) {
      console.error('Error updating user permissions:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  const itemBg = isDarkMode ? 'bg-[#161C2A] text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200';
  // UI Fix applied here
  const inputBgStyle = `px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden transition-colors w-full sm:w-64 ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`;

  if (isLoading) return <div className="text-center py-12 text-xs text-slate-500">Syncing active institutional user registry...</div>;

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">User Directories</h2>
          <p className="text-xs text-slate-400 mt-0.5">Manage access control levels, and approve waiting room applications.</p>
        </div>
      </div>

      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <h3 className="text-sm font-bold">Workspace Access Logs</h3>
          <input type="text" placeholder="Filter members by name..." value={searchFilter} onChange={(e) => setSearchFilter(e.target.value)} className={inputBgStyle} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <th className="pb-3 pl-2">Member Profile</th>
                <th className="pb-3">Permission Tier</th>
                <th className="pb-3">Operational Status</th>
                <th className="pb-3 pr-2 text-right">Actions</th>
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
                      <div className={`font-semibold transition-colors ${isDarkMode ? 'text-slate-200 group-hover:text-white' : 'text-slate-800 group-hover:text-slate-900'}`}>{member.full_name || 'Pending Application'}</div>
                      <div className="text-[10px] text-slate-500 font-medium">@{member.username || 'no_handle'}</div>
                    </div>
                  </td>
                  <td className="py-3.5">
                    <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${itemBg}`}>{member.permission_tier || 'General Member'}</span>
                  </td>
                  <td className="py-3.5">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${member.operational_status === 'Active' ? 'bg-emerald-500/10 text-emerald-500' : member.operational_status === 'Under Review' ? 'bg-amber-500/10 text-amber-500' : 'bg-rose-500/10 text-rose-500'}`}>
                      {member.operational_status || 'Pending'}
                    </span>
                  </td>
                  <td className="py-3.5 pr-2 text-right">
                    <button 
                      onClick={() => {
                        setEditingUser(member);
                        setEditStatus(member.operational_status || 'Under Review');
                        setEditTier(member.permission_tier || 'General Member');
                      }}
                      className="px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-[10px] font-bold rounded-lg transition-colors cursor-pointer"
                    >
                      Manage Access
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Approval Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setEditingUser(null)}>
          <form onSubmit={handleUpdateUser} className={`w-full max-w-sm p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
            <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Modify User Clearance</h3>
            <p className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{editingUser.full_name}</p>
            
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-400">Account Status</label>
              <select value={editStatus} onChange={e => setEditStatus(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                <option value="Under Review">Under Review (Waiting Room)</option>
                <option value="Active">Active (Approved)</option>
                <option value="Suspended">Suspended</option>
              </select>

              <label className="block text-xs font-semibold text-slate-400 pt-2">Permission Tier</label>
              <select value={editTier} onChange={e => setEditTier(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                <option value="General Member">General Member (Read-Only)</option>
                <option value="Finance Officer">Finance Officer</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
            
            <div className="flex justify-end gap-2 pt-4">
              <button type="button" onClick={() => setEditingUser(null)} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-[10px] ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
              <button type="submit" disabled={isUpdating} className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isUpdating ? 'Saving...' : 'Save Permissions'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
