#!/usr/bin/env python3
"""
Light/dark theme fixes for Quadra Assets.

Usage (from the project root, where src/ lives):
    python3 apply_theme_fixes.py            # patches ./src
    python3 apply_theme_fixes.py path/to/src

Prerequisite: src/components/CurrencySwitcher.tsx must already exist.

Safety:
  * Every edit must match an exact, expected number of places. If a file
    doesn't look the way this script expects, that file is left untouched
    and the problem is reported.
  * A .bak copy of each file is written before it is changed.
  * Safe to run twice: already-applied edits are skipped.
"""
import re
import shutil
import sys
from pathlib import Path


class PatchError(Exception):
    pass


def r(t, old, new, n=1):
    """Exact string replace that must hit exactly n places."""
    if new in t:
        return t  # already applied
    found = t.count(old)
    if found != n:
        raise PatchError(f"expected {n} match(es), found {found}: {old[:90]!r}")
    return t.replace(old, new)


def rx(t, pattern, repl, n=1, done=None):
    """Regex replace that must hit exactly n places."""
    if done and done in t:
        return t
    found = len(re.findall(pattern, t, re.S))
    if found != n:
        raise PatchError(f"expected {n} match(es), found {found}: {pattern[:90]!r}")
    return re.sub(pattern, repl, t, flags=re.S)


# ---------------------------------------------------------------------
# Shared: replace the copy-pasted dark currency switcher
# ---------------------------------------------------------------------
SWITCHER = re.compile(
    r'<div className="flex bg-\[#161C2A\] p-1 border border-slate-800 rounded-xl gap-0\.5([^"]*)">\s*'
    r'\{CURRENCY_LIST\.map\(\(curr\) => \(.*?\)\)\}\s*</div>',
    re.S,
)


def swap_switcher(t):
    if '<CurrencySwitcher' in t:
        return t
    m = SWITCHER.search(t)
    if not m:
        raise PatchError('currency switcher block not found')
    extra = m.group(1).strip()
    cls = f' className="{extra}"' if extra else ''
    tag = ('<CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} '
           'onChange={setActiveCurrency}' + cls + ' />')
    t = t[:m.start()] + tag + t[m.end():]

    m = re.search(r"import \{([^}]*)\} from '\.\./lib/currency';\n", t)
    if not m:
        raise PatchError("import from '../lib/currency' not found")
    names = m.group(1)
    if t.count('CURRENCY_LIST') == 1:  # only the import still mentions it
        names = names.replace(' CURRENCY_LIST,', '')
    new_import = ("import {" + names + "} from '../lib/currency';\n"
                  "import CurrencySwitcher from './CurrencySwitcher';\n")
    return t[:m.start()] + new_import + t[m.end():]


# ---------------------------------------------------------------------
# Per-file patches
# ---------------------------------------------------------------------
def patch_dashboard_layout(t):
    # Tell the browser which theme is active so scrollbars and native
    # controls stop rendering white-on-dark / dark-on-light.
    t = r(
        t,
        "    setStoredTheme(value);\n  };\n",
        "    setStoredTheme(value);\n  };\n"
        "  // Let the browser theme scrollbars and native controls to match.\n"
        "  useEffect(() => {\n"
        "    document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';\n"
        "  }, [isDarkMode]);\n",
    )
    # Give the whole dashboard a default text color so any heading
    # without an explicit color class inherits the right one.
    t = r(
        t,
        "font-sans transition-colors duration-300 relative ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}",
        "font-sans transition-colors duration-300 relative ${isDarkMode ? 'bg-[#030712] text-slate-100' : 'bg-slate-50 text-slate-900'}",
    )
    return t


def patch_member_dues(t):
    return swap_switcher(t)


def patch_portfolio(t):
    return swap_switcher(t)


def patch_interest_calculator(t):
    t = swap_switcher(t)
    t = r(
        t,
        '<h2 className="text-xl font-bold tracking-tight text-white">Investment Calculator</h2>',
        "<h2 className={`text-xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Investment Calculator</h2>",
    )
    return t


def patch_capital_liabilities(t):
    t = swap_switcher(t)
    t = r(
        t,
        '<p className="text-2xl font-bold tracking-tight text-white">{stat.value}</p>',
        "<p className={`text-2xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{stat.value}</p>",
    )
    t = r(
        t,
        '<div className="w-full h-1.5 bg-slate-800 rounded-full mt-4 overflow-hidden">',
        "<div className={`w-full h-1.5 rounded-full mt-4 overflow-hidden ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>",
    )
    t = r(
        t,
        '<h3 className="text-sm font-bold text-white">Ledger Transactions</h3>',
        "<h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Ledger Transactions</h3>",
    )
    t = r(
        t,
        '<td className="py-3.5 font-medium text-slate-200 text-xs">{row.description}</td>',
        "<td className={`py-3.5 font-medium text-xs ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.description}</td>",
    )
    return t


def patch_stats(t):
    t = swap_switcher(t)
    t = r(
        t,
        "  const innerBg = getInnerBg(isDarkMode);\n",
        "  const innerBg = getInnerBg(isDarkMode);\n"
        "  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';\n"
        "  const trackBg = isDarkMode ? 'bg-slate-800' : 'bg-slate-200';\n"
        "  const dashedBorder = isDarkMode ? 'border-slate-800' : 'border-slate-300';\n",
    )
    t = r(
        t,
        '<h2 className="text-xl font-bold tracking-tight text-white">Financial Intelligence Hub</h2>',
        "<h2 className={`text-xl font-bold tracking-tight ${strongText}`}>Financial Intelligence Hub</h2>",
    )
    t = r(
        t,
        '<h3 className="text-sm font-bold mb-1 text-white">',
        "<h3 className={`text-sm font-bold mb-1 ${strongText}`}>",
    )
    t = r(
        t,
        '<h3 className="text-sm font-bold text-white">',
        "<h3 className={`text-sm font-bold ${strongText}`}>",
        n=2,
    )
    t = r(
        t,
        '<span className="text-xl font-bold text-white">{risk.exposurePercent}%</span>',
        "<span className={`text-xl font-bold ${strongText}`}>{risk.exposurePercent}%</span>",
    )
    # Progress-bar tracks (3 x h-2 + 2 x h-3)
    t = rx(
        t,
        r'className="w-full h-(2|3) bg-slate-800 (rounded-(?:full|lg) overflow-hidden)"',
        lambda m: "className={`w-full h-" + m.group(1) + " ${trackBg} " + m.group(2) + "`}",
        n=5,
        done='${trackBg}',
    )
    t = r(
        t,
        "border border-dashed border-slate-800 ${innerBg}",
        "border border-dashed ${dashedBorder} ${innerBg}",
    )
    return t


def patch_balance_sheet(t):
    t = swap_switcher(t)
    t = r(
        t,
        "  const rowBorder = isDarkMode ? 'border-slate-800/60' : 'border-slate-100';\n",
        "  const rowBorder = isDarkMode ? 'border-slate-800/60' : 'border-slate-100';\n"
        "  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';\n"
        "  const bodyText = isDarkMode ? 'text-slate-300' : 'text-slate-700';\n"
        "  const dividerBorder = isDarkMode ? 'border-slate-800' : 'border-slate-200';\n",
    )
    t = r(
        t,
        '<h2 className="text-xl font-bold tracking-tight text-white">Financial Balance Sheet Statement</h2>',
        "<h2 className={`text-xl font-bold tracking-tight ${strongText}`}>Financial Balance Sheet Statement</h2>",
    )
    t = r(
        t,
        '<h3 className="text-base font-bold tracking-tight text-white">Quadra Assets Corp Statement of Financial Position</h3>',
        "<h3 className={`text-base font-bold tracking-tight ${strongText}`}>Quadra Assets Corp Statement of Financial Position</h3>",
    )
    t = r(
        t,
        '<span className="text-slate-300">{item.name}</span><span className="font-medium text-white">{formatCurrency(item.amount)}</span>',
        "<span className={bodyText}>{item.name}</span><span className={`font-medium ${strongText}`}>{formatCurrency(item.amount)}</span>",
        n=4,
    )
    t = r(
        t,
        '<div className="text-center border-b border-slate-800 pb-6">',
        "<div className={`text-center border-b ${dividerBorder} pb-6`}>",
    )
    t = rx(
        t,
        r'className="(text-xs font-black uppercase tracking-wider text-(?:sky|rose|indigo)-400 border-b) border-slate-800 (pb-1)"',
        lambda m: "className={`" + m.group(1) + " ${dividerBorder} " + m.group(2) + "`}",
        n=3,
        done='${dividerBorder} pb-1',
    )
    t = r(
        t,
        'className="flex justify-between text-xs font-bold bg-slate-500/5 p-3 rounded-xl border border-slate-800 mt-4"',
        "className={`flex justify-between text-xs font-bold bg-slate-500/5 p-3 rounded-xl border ${dividerBorder} mt-4`}",
        n=2,
    )
    t = r(
        t,
        'className="pt-6 border-t border-slate-800 text-center text-xs text-emerald-400 font-semibold flex items-center justify-center gap-1.5 bg-emerald-500/5 p-3 rounded-xl"',
        "className={`pt-6 border-t ${dividerBorder} text-center text-xs text-emerald-400 font-semibold flex items-center justify-center gap-1.5 bg-emerald-500/5 p-3 rounded-xl`}",
    )
    t = r(t, '<span className="text-slate-200">TOTAL ASSETS</span>', '<span className={strongText}>TOTAL ASSETS</span>')
    t = r(t, '<span className="text-slate-200">TOTAL LIABILITIES & EQUITY</span>', '<span className={strongText}>TOTAL LIABILITIES & EQUITY</span>')
    t = r(
        t,
        '<span className="text-slate-200 font-mono">{statementReference}</span>',
        "<span className={`font-mono ${strongText}`}>{statementReference}</span>",
    )
    t = r(
        t,
        '<span className="text-slate-300">{formatCurrency(totalLiabilitiesGhs)}</span>',
        "<span className={bodyText}>{formatCurrency(totalLiabilitiesGhs)}</span>",
    )
    t = r(
        t,
        '<h3 className="text-sm font-bold text-slate-200">No Statement Compiled</h3>',
        "<h3 className={`text-sm font-bold ${strongText}`}>No Statement Compiled</h3>",
    )
    t = r(
        t,
        "border border-dashed border-slate-700/60 ${containerBg}",
        "border border-dashed ${isDarkMode ? 'border-slate-700/60' : 'border-slate-300'} ${containerBg}",
    )
    return t


def patch_profile_settings(t):
    # The old class string set BOTH text-white and text-slate-900 (and two
    # backgrounds) on the same input, so Tailwind's stylesheet order — not
    # the string order — decided the winner, and white text won in light mode.
    t = r(
        t,
        "  const iconInputClass = `w-full pl-11 pr-4 py-2.5 bg-[#161C2A] border rounded-xl text-sm text-white focus:outline-hidden focus:border-indigo-500 transition-colors ${isDarkMode ? 'border-slate-800' : 'border-slate-200 bg-slate-50 text-slate-900'}`;\n",
        "  const iconInputClass = `w-full pl-11 pr-4 py-2.5 border rounded-xl text-sm focus:outline-hidden focus:border-indigo-500 transition-colors ${\n"
        "    isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'\n"
        "  }`;\n",
    )
    t = r(
        t,
        'className="text-xs font-bold text-slate-400 hover:text-white transition-colors cursor-pointer bg-transparent border-0 px-2 py-2.5"',
        "className={`text-xs font-bold text-slate-400 ${isDarkMode ? 'hover:text-white' : 'hover:text-slate-900'} transition-colors cursor-pointer bg-transparent border-0 px-2 py-2.5`}",
    )
    return t


def patch_messages(t):
    t = r(
        t,
        "  const containerBg = getContainerBg(isDarkMode);\n",
        "  const containerBg = getContainerBg(isDarkMode);\n"
        "  const inputTone = isDarkMode\n"
        "    ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500'\n"
        "    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400';\n",
    )
    # Search box: was a styled <div> wrapped around a styled <input>
    # (double border) with conflicting light/dark classes.
    t = rx(
        t,
        r'<div className=\{`w-full px-3 py-1\.5 rounded-lg text-xs border focus:outline-hidden \$\{\s*isDarkMode \?.*?\}`\}>\s*'
        r'<input type="text" placeholder="Search conversations\.\.\." .*?/>\s*</div>',
        '<div className="p-2">\n'
        '          <input type="text" placeholder="Search conversations..." '
        'className={`w-full px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden ${inputTone}`} />\n'
        '        </div>',
        done='${inputTone}`} />',
    )
    t = r(
        t,
        '<h4 className="text-xs font-bold truncate text-slate-200">',
        "<h4 className={`text-xs font-bold truncate ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>",
    )
    t = r(
        t,
        '<div className="lg:col-span-8 flex flex-col h-full bg-slate-950/20">',
        "<div className={`lg:col-span-8 flex flex-col h-full ${isDarkMode ? 'bg-slate-950/20' : 'bg-slate-100/60'}`}>",
    )
    t = r(
        t,
        '<h3 className="text-xs font-bold text-slate-200">Active Chat:',
        "<h3 className={`text-xs font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>Active Chat:",
    )
    t = r(
        t,
        "'text-indigo-200 text-right'",
        "(isDarkMode ? 'text-indigo-200 text-right' : 'text-indigo-500 text-right')",
    )
    t = r(
        t,
        "className={`flex-1 px-4 py-2.5 rounded-xl text-xs bg-[#161C2A] border border-slate-800 text-white focus:outline-hidden ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}",
        "className={`flex-1 px-4 py-2.5 rounded-xl text-xs border focus:outline-hidden ${inputTone}`}",
    )
    return t


FILES = {
    'pages/DashboardLayout.tsx': patch_dashboard_layout,
    'components/MemberDuesView.tsx': patch_member_dues,
    'components/InvestmentPortfolioView.tsx': patch_portfolio,
    'components/InterestCalculatorView.tsx': patch_interest_calculator,
    'components/CapitalLiabilitiesView.tsx': patch_capital_liabilities,
    'components/StatsView.tsx': patch_stats,
    'components/BalanceSheetView.tsx': patch_balance_sheet,
    'components/ProfileSettingsPanel.tsx': patch_profile_settings,
    'components/MessagesView.tsx': patch_messages,
}


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else 'src')
    if not src.is_dir():
        sys.exit(f"Can't find {src}/ — run this from the project root or pass the src path.")
    if not (src / 'components' / 'CurrencySwitcher.tsx').exists():
        sys.exit("Put CurrencySwitcher.tsx in src/components/ first, then re-run.")

    failures = 0
    for rel, fn in FILES.items():
        path = src / rel
        if not path.exists():
            print(f"  MISSING  {rel}")
            failures += 1
            continue
        original = path.read_text(encoding='utf-8')
        try:
            updated = fn(original)
        except PatchError as e:
            print(f"  SKIPPED  {rel}\n           {e}")
            failures += 1
            continue
        if updated == original:
            print(f"  already  {rel}")
            continue
        bak = path.with_suffix(path.suffix + '.bak')
        if not bak.exists():
            shutil.copy2(path, bak)
        path.write_text(updated, encoding='utf-8')
        print(f"  patched  {rel}")

    print("\nDone." if not failures else f"\nDone with {failures} problem(s) — see above.")
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
