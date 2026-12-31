import { useState } from 'react';
import { supabase } from '../supabaseClient';

interface InviteCodeFormProps {
  isDarkMode: boolean;
  /** Called with the code and the address it was sent to. */
  onAccepted: (code: string, email: string) => void;
}

/** First step of signing up: the code from the invitation email. */
export default function InviteCodeForm({ isDarkMode, onAccepted }: InviteCodeFormProps) {
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setCodeError(null);
    const { data: invitedEmail, error } = await supabase.rpc('check_invite_code', { p_code: code });
    setChecking(false);
    if (error) {
      console.error('Invitation code check failed:', error);
      setCodeError('The code could not be checked. Try again in a minute.');
    } else if (!invitedEmail) {
      setCodeError('This code is not valid or has expired. Codes last one hour. Check your invitation email, or ask the administrator to send a new invitation.');
    } else {
      onAccepted(code, invitedEmail);
    }
  };

  return (
    <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
      {codeError && (
        <div role="alert" className="p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl font-medium">
          {codeError}
        </div>
      )}
      <div className="space-y-1.5 text-left">
        <label htmlFor="invite-code" className="text-sm font-medium text-slate-300">Invitation code</label>
        <input
          id="invite-code"
          type="text"
          required
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="XXXX-XXXX"
          className={`w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-lg font-mono tracking-widest text-center ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
        />
      </div>
      <button
        type="submit"
        disabled={checking || !code.trim()}
        className="w-full py-3 mt-4 bg-white text-black font-semibold rounded-xl hover:bg-slate-100 transition-colors cursor-pointer text-sm tracking-wide shadow-md shadow-black/20 transform active:scale-95 disabled:opacity-50"
      >
        {checking ? 'Checking...' : 'Continue'}
      </button>
    </form>
  );
}
