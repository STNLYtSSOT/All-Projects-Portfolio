import { ArrowRight, Menu, Moon, Sun } from 'lucide-react';
import { motion, useScroll, useTransform } from 'motion/react';
import { Link } from 'react-router';
import { useTheme } from '../../lib/theme.ts';
import { Logo } from '../ui/Logo.tsx';

const LINKS = [
  ['How it works', '#how-it-works'],
  ['Features', '#features'],
  ['Roles', '#roles'],
  ['Security', '#security'],
] as const;

/** Floating pill navigation, centred at the top. Gains a soft shadow once scrolled. */
export function LandingNav() {
  const { isDark, toggle } = useTheme();
  const { scrollY } = useScroll();
  const shadow = useTransform(scrollY, [0, 80], ['0 0 0 rgba(0,0,0,0)', '0 12px 40px -18px rgba(42,38,34,0.35)']);
  return (
    <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <motion.nav style={{ boxShadow: shadow }} className="border-base-300 bg-base-100/85 flex w-full max-w-4xl items-center gap-2 rounded-full border py-1.5 pr-1.5 pl-4 backdrop-blur-md">
        <Link to="/" aria-label="Vednan home">
          <Logo />
        </Link>
        <ul className="mx-auto hidden items-center gap-1 md:flex">
          {LINKS.map(([label, href]) => (
            <li key={href}>
              <a href={href} className="hover:bg-base-200 rounded-full px-3 py-1.5 text-sm transition-colors">
                {label}
              </a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <button type="button" onClick={toggle} className="btn btn-ghost btn-circle btn-sm" aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}>
            {isDark ? <Sun className="size-4" strokeWidth={1.5} /> : <Moon className="size-4" strokeWidth={1.5} />}
          </button>
          <div className="dropdown dropdown-end md:hidden">
            <button type="button" tabIndex={0} className="btn btn-ghost btn-circle btn-sm" aria-label="Open menu">
              <Menu className="size-4" strokeWidth={1.5} />
            </button>
            <ul tabIndex={0} className="menu dropdown-content rounded-box border-base-300 bg-base-100 z-10 mt-3 w-48 border p-2 shadow-lg">
              {LINKS.map(([label, href]) => (
                <li key={href}>
                  <a href={href}>{label}</a>
                </li>
              ))}
            </ul>
          </div>
          <Link to="/sign-in" className="btn btn-primary btn-sm rounded-full px-4">
            Sign in <ArrowRight className="size-3.5" strokeWidth={2} />
          </Link>
        </div>
      </motion.nav>
    </div>
  );
}
