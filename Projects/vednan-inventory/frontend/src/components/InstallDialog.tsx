/** Puts the app on this phone or computer, or on an iPhone says where to tap. */
import { Share, SquarePlus } from 'lucide-react';
import { useInstall } from '../lib/install.ts';
import { Modal } from './ui/form.tsx';
import { LogoMark } from './ui/Logo.tsx';

export function InstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { steps, ask } = useInstall();
  return (
    <Modal
      blur
      open={open}
      onClose={onClose}
      title="Install app"
      footer={
        steps ? (
          <button type="button" className="btn btn-neutral" onClick={onClose}>
            Got it
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Not now
            </button>
            <button type="button" className="btn btn-neutral" onClick={() => void ask().then(onClose)}>
              Install
            </button>
          </>
        )
      }
    >
      <div className="flex items-center gap-4">
        <LogoMark className="size-14" />
        <p className="text-sm">Vednan gets its own icon and opens in its own window, like any other app. It still needs the internet, and you still sign in.</p>
      </div>
      {steps && (
        <ol className="mt-5 space-y-3 text-sm">
          <li className="flex gap-3">
            <Share className="text-muted size-5 shrink-0" strokeWidth={1.6} />
            <span>
              Tap <strong>Share</strong>. If you don’t see it, tap the three dots by the address first.
            </span>
          </li>
          <li className="flex gap-3">
            <SquarePlus className="text-muted size-5 shrink-0" strokeWidth={1.6} />
            <span>
              Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
            </span>
          </li>
        </ol>
      )}
    </Modal>
  );
}
