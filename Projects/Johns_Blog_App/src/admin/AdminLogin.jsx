import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [factorId, setFactorId] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (requiresMfa) {
      // 2FA TOTP Verification Step
      const { data, error } = await supabase.auth.mfa.challenge({ factorId });
      if (error) {
        setError(error.message);
        setLoading(false);
        return;
      }
      
      const challengeId = data.id;
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId,
        code: mfaCode
      });

      if (verifyError) {
        setError(verifyError.message);
      } else {
        navigate('/admin');
      }
    } else {
      // Step 1: Email/Password
      const {  error } = await supabase.auth.signInWithPassword({ email, password });
      
      if (error) {
        setError(error.message);
        setLoading(false);
        return;
      }

      // Check if MFA is enrolled for this user
      const { data: mfaData, error: mfaError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      
      if (mfaError) {
        setError(mfaError.message);
      } else if (mfaData.nextLevel === 'aal2' && mfaData.currentLevel === 'aal1') {
        // User has MFA setup but hasn't verified this session
        const factors = await supabase.auth.mfa.listFactors();
        const totpFactor = factors.data.totp[0];
        
        if (totpFactor) {
          setFactorId(totpFactor.id);
          setRequiresMfa(true);
        }
      } else {
        navigate('/admin');
      }
    }
    setLoading(false);
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f6fafe] p-4" style={{ backgroundImage: "url('/blue_Gradient background.png')", backgroundSize: 'cover' }}>
      <div className="w-full max-w-md bg-white p-8 border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
        <h1 className="text-3xl font-black text-slate-900 tracking-tight mb-2">Restricted Access</h1>
        <p className="text-slate-600 font-medium mb-8">Workspace authentication required.</p>
        
        {error && <div className="mb-6 p-3 bg-red-100 border border-red-400 text-red-700 text-sm font-bold">{error}</div>}

        <form onSubmit={handleLogin} className="flex flex-col gap-5">
          {!requiresMfa ? (
            <>
              <div>
                <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Email</label>
                <input 
                  type="email" 
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Password</label>
                <input 
                  type="password" 
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
                  required
                />
              </div>
            </>
          ) : (
            <div>
              <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">6-Digit Authenticator Code</label>
              <input 
                type="text" 
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528] tracking-widest text-center text-xl"
                required
              />
            </div>
          )}
          
          <button 
            type="submit" 
            disabled={loading}
            className="mt-4 w-full bg-[#EAF528] text-black border-2 border-black px-6 py-4 font-black text-lg hover:bg-black hover:text-[#EAF528] transition-colors disabled:opacity-50"
          >
            {loading ? 'Authenticating...' : requiresMfa ? 'Verify Token' : 'Secure Log In'}
          </button>
        </form>
      </div>
    </div>
  );
}