import { type CurrencyCode, CURRENCY_LIST } from '../lib/currency';

interface CurrencySwitcherProps {
  isDarkMode: boolean;
  value: CurrencyCode;
  onChange: (curr: CurrencyCode) => void;
  className?: string;
}

/**
 * Shared GHS / USD / EUR / GBP toggle. Replaces the copy-pasted
 * `bg-[#161C2A] border-slate-800` block that stayed dark in light mode.
 * Works with both prop-driven currency state (Dues, Portfolio, Capital,
 * Calculator) and local state (Stats, Balance Sheet).
 */
export default function CurrencySwitcher({ isDarkMode, value, onChange, className = '' }: CurrencySwitcherProps) {
  const trackStyle = isDarkMode
    ? 'bg-[#161C2A] border-slate-800'
    : 'bg-slate-100 border-slate-200';

  return (
    <div
      role="group"
      aria-label="Display currency"
      className={`flex p-1 border rounded-xl gap-0.5 ${trackStyle} ${className}`}
    >
      {CURRENCY_LIST.map((curr) => {
        const isActive = value === curr;
        const idleStyle = isDarkMode
          ? 'text-slate-400 hover:text-white'
          : 'text-slate-500 hover:text-slate-900';

        return (
          <button
            key={curr}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(curr)}
            className={`px-2.5 py-1 text-[10px] font-black rounded-lg transition-colors cursor-pointer ${
              isActive ? 'bg-indigo-600 text-white' : idleStyle
            }`}
          >
            {curr}
          </button>
        );
      })}
    </div>
  );
}
