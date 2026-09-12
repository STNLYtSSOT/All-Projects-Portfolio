import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import ConfirmDialog from './ConfirmDialog';

export default function SubscribersManager() {
  const [subscribers, setSubscribers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    async function fetchSubscribers() {
      const { data } = await supabase
        .from('subscribers')
        .select('*')
        .order('subscribed_at', { ascending: false });

      if (data) setSubscribers(data);
      setLoading(false);
    }
    fetchSubscribers();
  }, []);

  function handleSendNewsletter() {
    setConfirmOpen(true);
  }

  async function confirmSend() {
    setConfirmOpen(false);
    setSending(true);
    const { data, error } = await supabase.functions.invoke('send-newsletter');

    if (error || (data && data.error)) {
      alert(`Error: ${error?.message || data?.error}`);
    } else if (data && data.message) {
      alert(data.message);
    } else {
      alert(`Success! Newsletter sent to ${data.recipients} subscribers.`);
    }
    setSending(false);
  }

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex justify-between items-end mb-8">
        <h1 className="text-4xl font-black text-slate-900 tracking-tight">Newsletter & Subscribers</h1>
        <button
          onClick={handleSendNewsletter}
          disabled={sending}
          className="bg-black text-[#EAF528] border-2 border-black px-6 py-3 font-bold hover:bg-[#EAF528] hover:text-black transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-1 hover:translate-x-1 disabled:opacity-50"
        >
          {sending ? 'Dispatching...' : 'Preview & Send Digest'}
        </button>
      </div>

      <div className="bg-white border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] p-6 mb-12">
        <h2 className="text-xl font-black mb-4">Pipeline Status</h2>
        <p className="text-slate-600 mb-2"><strong>Total Active Subscribers:</strong> {subscribers.filter(s => s.status === 'active').length}</p>
        <p className="text-slate-600 text-sm italic">Click the button above to compile the 3 most recent articles and email them to the active list.</p>
      </div>

      <h2 className="text-2xl font-black text-slate-900 mb-4">Subscriber Directory</h2>
      <div className="bg-white border-2 border-black overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-100 border-b-2 border-black">
              <th className="p-4 font-bold uppercase tracking-widest text-xs">Email</th>
              <th className="p-4 font-bold uppercase tracking-widest text-xs">Status</th>
              <th className="p-4 font-bold uppercase tracking-widest text-xs">Subscribed Date</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="3" className="p-4 font-bold text-center">Loading list...</td></tr>
            ) : subscribers.length === 0 ? (
              <tr><td colSpan="3" className="p-4 text-center text-slate-500">No subscribers yet. Go test the form!</td></tr>
            ) : (
              subscribers.map(sub => (
                <tr key={sub.id} className="border-b border-gray-200 hover:bg-gray-50">
                  <td className="p-4 font-medium text-slate-900">{sub.email}</td>
                  <td className="p-4">
                    <span className={`text-xs font-bold px-2 py-1 uppercase tracking-wide border ${sub.status === 'active' ? 'bg-green-100 border-green-300 text-green-800' : 'bg-red-100 border-red-300 text-red-800'}`}>
                      {sub.status}
                    </span>
                  </td>
                  <td className="p-4 text-sm text-slate-600">
                    {new Date(sub.subscribed_at).toLocaleDateString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Send this newsletter?"
        message="This will dispatch the digest to all active subscribers immediately. This can't be undone."
        confirmLabel="Send now"
        loading={sending}
        onConfirm={confirmSend}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
