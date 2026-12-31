import { useState } from 'react';
import { supabase } from '../supabaseClient';

/**
 * Opened from the link sent to a new sign-in address, signed in or not. It
 * asks for a press because mail apps open links by themselves to scan them.
 */
export default function ConfirmEmailPage({ token, onDone }: { token: string; onDone: () => void }) {
  const [state, setState] = useState<'ask' | 'saving' | 'confirmed' | 'invalid' | 'failed'>('ask');

  const confirm = async () => {
    setState('saving');
    const { data, error } = await supabase.rpc('confirm_email_change', { p_token: token });
    if (error) console.error('Confirming the address failed:', error);
    setState(error ? 'failed' : data === 'confirmed' ? 'confirmed' : 'invalid');
  };

  const text = {
    ask: ['Confirm your new email address', 'Press the button to confirm that you can read this inbox. The Admin then approves the change.'],
    saving: ['Confirm your new email address', 'Press the button to confirm that you can read this inbox. The Admin then approves the change.'],
    confirmed: ['Address confirmed', 'The Admin has been told. Keep signing in with your current address until you get an email saying the change is done.'],
    invalid: ['This link no longer works', 'It has expired, was cancelled, or was replaced by a newer one. Start the change again under Settings.'],
    failed: ['That did not work', 'Check your connection and try again.'],
  }[state];
  const isOpen = state === 'ask' || state === 'saving' || state === 'failed';

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#030712] text-white">
      <div className="max-w-md w-full p-8 rounded-3xl border border-slate-800 bg-[#0B0F19] text-center">
        <img src="/email-logo.png" alt="" width={56} height={56} className="mx-auto mb-5" />
        <h1 className="text-xl font-bold mb-2">{text[0]}</h1>
        <p role="status" className="text-sm text-slate-400 leading-relaxed mb-6">{text[1]}</p>
        <button type="button" onClick={isOpen ? confirm : onDone} disabled={state === 'saving'} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl font-bold cursor-pointer transition-colors">
          {state === 'saving' ? 'Confirming...' : state === 'ask' ? 'Confirm this address' : state === 'failed' ? 'Try again' : 'Open Quadra Assets'}
        </button>
      </div>
    </div>
  );
}
