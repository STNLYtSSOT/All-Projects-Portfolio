import { useState, useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';

export default function Layout() {

  const [showTopBtn, setShowTopBtn] = useState(false);

  // Listen for scrolling to show/hide the button
  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 400) {
        setShowTopBtn(true);
      } else {
        setShowTopBtn(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Function to smoothly scroll back up
  const goToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  return (
    <div className="min-h-screen flex flex-col font-sans bg-white">
      {/* NAVIGATION - Seamless Yellow */}
      <nav className="fixed top-0 w-full z-50 bg-white/10 backdrop-blur-md border-b border-white/20 transition-all duration-300">
        <div className="flex justify-between items-center p-4 md:px-8">
          
          {/* Logo/Name */}
          <Link to="/" className="text-xl font-black text-slate-900 tracking-tight">
            John Newman's Blog
          </Link>

          {/* Links */}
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

      {/* FOOTER - Updated to use the custom gradient background image */}
      <footer 
        className="w-full pt-16 pb-8 px-8 border-t-2 border-black bg-cover bg-center"
        style={{ backgroundImage: "url('/blue_Gradient background.png')" }}
      >
        <div className="max-w-7xl mx-auto">

          {/* FLOATING BACK-TO-TOP BUTTON */}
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
            <form className="flex gap-4" onSubmit={(e) => e.preventDefault()}>
              <input 
                type="email" 
                placeholder="Enter your email" 
                className="grow px-4 py-3 bg-white/90 border border-black text-black placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-black"
                required
              />
              <button 
                type="submit" 
                className="bg-black text-[#C5E0F6] px-8 py-3 font-bold hover:bg-gray-800 transition-colors"
              >
                Subscribe
              </button>
            </form>
          </div>

          <div className="h-px w-full bg-black/20 mb-12"></div>

          {/* Footer Links - 3 Columns */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 text-sm text-black mb-12">
            {/* Column 1: Blog */}
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Blog</h3>
              <p className="leading-relaxed mb-6 font-medium">
                Transforming ideas through technical insights and modern workflows. Your success is our mission.
              </p>
            </div>

            {/* Column 2: Company */}
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Company</h3>
              <ul className="space-y-3 font-medium">
                <li><Link to="/about" className="hover:opacity-70 transition-opacity">About Me</Link></li>
                <li><Link to="/about" className="hover:opacity-70 transition-opacity">Career</Link></li>
              </ul>
            </div>

            {/* Column 3: Contact */}
            <div>
              <h3 className="font-black mb-4 uppercase tracking-wider text-xs border-b border-black/20 pb-2 inline-block">Contact</h3>
              <ul className="space-y-3 font-medium">
                <li>📍 123 Creator St, Digital City</li>
                <li>✉️ hello@yourdomain.com</li>
                <li>📞 +1 234 567 890</li>
              </ul>
            </div>
          </div>

          {/* Copyright */}
          <div className="text-sm font-medium text-black/60">
            © {new Date().getFullYear()} John Newman's Blog. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}