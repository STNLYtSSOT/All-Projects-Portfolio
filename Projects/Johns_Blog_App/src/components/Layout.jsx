import { useState, useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { SOCIAL_ICONS } from '../lib/socialIcons';
import AnimatedBrand from './AnimatedBrand';

const SOCIAL_LINKS = [
  { key: 'whatsapp', field: 'social_whatsapp_url', label: 'WhatsApp' },
  { key: 'tiktok', field: 'social_tiktok_url', label: 'TikTok' },
  { key: 'linkedin', field: 'social_linkedin_url', label: 'LinkedIn' },
  { key: 'x', field: 'social_x_url', label: 'X' },
  { key: 'instagram', field: 'social_instagram_url', label: 'Instagram' },
];

export default function Layout() {
  const { settings } = useSiteSettings();
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [subStatus, setSubStatus] = useState('idle');
  const [subMsg, setSubMsg] = useState('');

  useEffect(() => {
    const handleScroll = () => setShowTopBtn(window.scrollY > 400);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const goToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const handleSubscribe = async (e) => {
    e.preventDefault();
    setSubStatus('loading');

    const { error } = await supabase
      .from('subscribers')
      .insert([{ email }]);

    if (error) {
      if (error.code === '23505') {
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

    setTimeout(() => {
      setSubStatus('idle');
      setSubMsg('');
    }, 5000);
  };

  const activeSocials = SOCIAL_LINKS.filter(s => settings?.[s.field]);

  return (
    <div className="min-h-screen flex flex-col font-sans bg-white">
      {/* NAVIGATION */}
      <nav className="fixed top-0 w-full z-50 bg-white/10 backdrop-blur-md border-b border-white/20 transition-all duration-300">
        <div className="flex justify-between items-center p-4 md:px-8">
          <Link to="/" onClick={() => setMobileOpen(false)}>
            <AnimatedBrand
              symbolClassName="w-7 h-7"
              textClassName="text-xl font-black text-slate-900 tracking-tight"
            />
          </Link>

          <div className="hidden md:flex space-x-6 text-sm font-semibold text-slate-800">
            <Link to="/" className="hover:text-black transition-colors">Home</Link>
            <Link to="/articles" className="hover:text-black transition-colors">Articles</Link>
            <Link to="/about" className="hover:text-black transition-colors">About</Link>
          </div>

          <button
            className="md:hidden flex flex-col gap-1.5 p-2"
            onClick={() => setMobileOpen(o => !o)}
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
          >
            <span className={`block w-6 h-0.5 bg-slate-900 transition-transform ${mobileOpen ? 'rotate-45 translate-y-2' : ''}`} />
            <span className={`block w-6 h-0.5 bg-slate-900 transition-opacity ${mobileOpen ? 'opacity-0' : ''}`} />
            <span className={`block w-6 h-0.5 bg-slate-900 transition-transform ${mobileOpen ? '-rotate-45 -translate-y-2' : ''}`} />
          </button>
        </div>

        {mobileOpen && (
          <div className="md:hidden flex flex-col bg-white border-t border-slate-200 px-4 py-4 gap-4 text-sm font-semibold text-slate-800">
            <Link to="/" onClick={() => setMobileOpen(false)} className="hover:text-black">Home</Link>
            <Link to="/articles" onClick={() => setMobileOpen(false)} className="hover:text-black">Articles</Link>
            <Link to="/about" onClick={() => setMobileOpen(false)} className="hover:text-black">About</Link>
          </div>
        )}
      </nav>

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
              <p className="leading-relaxed mb-6 font-medium">
                {settings?.footer_blog_text || 'Bringing you the latest insights and stories from the people who matter in Ghana'}
              </p>
            </div>
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Company</h3>
              <ul className="space-y-3 font-medium">
                <li><Link to="/about" className="hover:opacity-70 transition-opacity">About Me</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Contact</h3>
              <ul className="space-y-3 font-medium mb-5">
                {settings?.contact_location && <li>📍 {settings.contact_location}</li>}
                {settings?.contact_email && (
                  <li>
                    ✉️ <a href={`mailto:${settings.contact_email}`} className="hover:opacity-70 transition-opacity">{settings.contact_email}</a>
                  </li>
                )}
                {settings?.contact_phone && (
                  <li>
                    📞 <a href={`tel:${settings.contact_phone.replace(/\s+/g, '')}`} className="hover:opacity-70 transition-opacity">{settings.contact_phone}</a>
                  </li>
                )}
              </ul>

              {activeSocials.length > 0 && (
                <div className="flex items-center gap-3">
                  {activeSocials.map(social => (
                    <a
                      key={social.key}
                      href={settings[social.field]}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={social.label}
                      className="w-8 h-8 flex items-center justify-center rounded-full border border-black/15 text-black/60 hover:text-black hover:border-black transition-colors"
                    >
                      {SOCIAL_ICONS[social.key]}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Copyright & Hidden Admin Link */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-medium text-black/60">
            <span>© {new Date().getFullYear()} John Newman's Blog. All rights reserved.</span>
            <Link to="/admin" aria-label="Workspace Access" className="opacity-20 hover:opacity-100 hover:text-black transition-all duration-300">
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
