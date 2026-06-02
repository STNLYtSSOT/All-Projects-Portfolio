interface ToastProps {
  message: string;
  isDarkMode: boolean;
}

export default function Toast({ message, isDarkMode }: ToastProps) {
  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border shadow-xl animate-fade-in transition-all duration-300 ${
      isDarkMode 
        ? 'bg-slate-900/90 border-slate-800 text-emerald-400 shadow-emerald-500/5' 
        : 'bg-white/90 border-slate-200 text-emerald-600 shadow-slate-900/5'
    }`}>
      {/* Dynamic Success Checkmark Icon SVG */}
      <svg className="w-4 h-4 shrink-0 animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
      </svg>
      <span className="text-xs font-semibold tracking-wide text-white">{message}</span>
    </div>
  );
}
