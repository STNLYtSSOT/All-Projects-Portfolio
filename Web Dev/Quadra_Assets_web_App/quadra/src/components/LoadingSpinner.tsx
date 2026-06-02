interface LoadingSpinnerProps {
  isDarkMode: boolean;
  message?: string;
}

export default function LoadingSpinner({ isDarkMode, message = "Fetching secure workspace data..." }: LoadingSpinnerProps) {
  return (
    <div className="flex flex-col items-center justify-center p-12 w-full animate-fade-in space-y-4">
      {/* Outer circular rotating ring tracking loop tracks tailwind animations */}
      <div className="relative w-10 h-10">
        <div className="absolute inset-0 rounded-full border-4 border-slate-300/20 dark:border-slate-800" />
        <div className="absolute inset-0 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
      </div>
      {/* Accompanying descriptive interface tracking information helper text status */}
      <p className={`text-xs font-medium tracking-wide ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
        {message}
      </p>
    </div>
  );
}
