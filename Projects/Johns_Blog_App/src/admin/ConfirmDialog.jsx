import { AnimatePresence, motion } from 'framer-motion';

/**
 * Shared confirmation dialog, replacing window.confirm() everywhere in
 * the admin. Unlike window.confirm() (synchronous, blocks and returns
 * true/false immediately), this is async by nature — it opens, and the
 * calling component's onConfirm only fires once the user actually clicks
 * the confirm button. Callers need an `open` boolean in their own state
 * rather than a single blocking call.
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-90 flex items-center justify-center p-4">
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={loading ? undefined : onCancel}
            aria-hidden="true"
          />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-label={title}
            className="relative w-full max-w-sm bg-white border-2 border-black shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] p-6"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <h2 className="text-xl font-black text-slate-900 mb-2">{title}</h2>
            <p className="text-slate-600 text-sm font-medium mb-6 leading-relaxed">{message}</p>

            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={onCancel}
                disabled={loading}
                className="px-5 py-2.5 font-bold text-sm border-2 border-black bg-white text-black hover:bg-gray-100 transition-colors disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={loading}
                className={`px-5 py-2.5 font-bold text-sm border-2 border-black transition-colors disabled:opacity-50 ${
                  danger
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-[#EAF528] text-black hover:bg-black hover:text-[#EAF528]'
                }`}
              >
                {loading ? 'Please wait…' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
