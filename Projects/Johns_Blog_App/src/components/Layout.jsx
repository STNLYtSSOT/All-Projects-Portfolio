import { useState, useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function Layout() {
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [email, setEmail] = useState('');
  const [subStatus, setSubStatus] = useState('idle'); 
  const [subMsg, setSubMsg] = useState('');

  useEffect(() => {
    const handleScroll = () => {
      setShowTopBtn(window.scrollY > 400);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const goToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubscribe = async (e) => {
    e.preventDefault();
    setSubStatus('loading');
    
    const { error } = await supabase
      .from('subscribers')
      .insert([{ email }]);
      
    if (error) {
      if (error.code === '23505') { // Postgres unique constraint violation
         setSubMsg('This email is already on the list.');
         setSubStatus('success');
      } else {
         setSubMsg('Something went wrong. Please try again.');
         setSubStatus('error');
      }
    } else {
      setSubMsg('Successfully subscribed!');
      setSubStatus('success');
      setEmail('');
    }

    // Reset message after 5 seconds
    setTimeout(() => {
      setSubStatus('idle');
      setSubMsg('');
    }, 5000);
  };

  return (
    <div className="min-h-screen flex flex-col font-sans bg-white">
      {/* NAVIGATION */}
      <nav className="fixed top-0 w-full z-50 bg-white/10 backdrop-blur-md border-b border-white/20 transition-all duration-300">
        <div className="flex justify-between items-center p-4 md:px-8">
          <Link to="/" className="text-xl font-black text-slate-900 tracking-tight">John Newman's Blog</Link>
          <div className="flex space-x-6 text-sm font-semibold text-slate-800">
            <Link to="/" className="hover:text-black transition-colors">Home</Link>
            <Link to="/articles" className="hover:text-black transition-colors">Articles</Link>
            <Link to="/about" className="hover:text-black transition-colors">About</Link>
          </div>
        </div>
      </nav>

      {/* MAIN CONTENT AREA */}
      <main className="grow w-full">
        <Outlet />
      </main>

      {/* FOOTER */}
      <footer className="w-full pt-16 pb-8 px-8 border-t-2 border-black bg-cover bg-center" style={{ backgroundImage: "url('/blue_Gradient background.png')" }}>
        <div className="max-w-7xl mx-auto">
          {showTopBtn && (
            <button
              onClick={goToTop}
              className="fixed bottom-8 right-8 z-50 flex items-center justify-center w-14 h-14 bg-[#EAF528] border-2 border-black text-black text-2xl font-black rounded-full shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] transition-all duration-200"
              aria-label="Back to top"
            >
              ↑
            </button>
          )}
          
          {/* Newsletter Section */}
          <div className="mb-16 max-w-2xl">
            <h2 className="text-4xl font-black tracking-tight mb-3 text-black">Subscribe to Our Newsletter</h2>
            <p className="text-black/80 font-medium mb-6">Stay updated with the latest trends and insights.</p>
            <form className="flex flex-col sm:flex-row gap-4" onSubmit={handleSubscribe}>
              <input 
                type="email" 
                placeholder="Enter your email" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={subStatus === 'loading'}
                className="grow px-4 py-3 bg-white/90 border border-black text-black placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-black disabled:opacity-50"
                required
              />
              <button 
                type="submit" 
                disabled={subStatus === 'loading'}
                className="bg-black text-[#C5E0F6] px-8 py-3 font-bold hover:bg-gray-800 transition-colors disabled:opacity-50 min-w-35"
              >
                {subStatus === 'loading' ? 'Sending...' : 'Subscribe'}
              </button>
            </form>
            {subMsg && (
              <p className={`mt-3 font-bold text-sm ${subStatus === 'error' ? 'text-red-600' : 'text-green-700'}`}>
                {subMsg}
              </p>
            )}
          </div>

          <div className="h-px w-full bg-black/20 mb-12"></div>

          {/* Footer Links */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 text-sm text-black mb-12">
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Blog</h3>
              <p className="leading-relaxed mb-6 font-medium">Bringing you the latest insights and stories from the people who matter in Ghana</p>
            </div>
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Company</h3>
              <ul className="space-y-3 font-medium">
                <li><Link to="/about" className="hover:opacity-70 transition-opacity">About Me</Link></li>
                <li><Link to="/about" className="hover:opacity-70 transition-opacity">Career</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Contact</h3>
              <ul className="space-y-3 font-medium">
                <li>📍 Greater Accra, Accra</li>
                <li>✉️ acquahnewman21@gmail.com</li>
                <li>📞 +233 55 712 9744</li>
              </ul>
            </div>
          </div>

          {/* Copyright & Hidden Admin Link */}
          <div className="flex justify-start items-center gap-3 text-sm font-medium text-black/60">
            <span>© {new Date().getFullYear()} John Newman's Blog. All rights reserved.</span>
            <Link to="/admin" aria-label="Workspace Access" className="opacity-5 hover:opacity-100 hover:text-black transition-all duration-300">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}