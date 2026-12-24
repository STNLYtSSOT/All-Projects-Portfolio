/** Puts the app on this phone or computer, or on an iPhone says where to tap. */
import { BellRing, Share, SquarePlus } from 'lucide-react';
import { useInstall } from '../lib/install.ts';
import { Modal } from './ui/form.tsx';
import { LogoMark } from './ui/Logo.tsx';

export function InstallDialog({ open, onClose, forAlerts }: { open: boolean; onClose: () => void; /** Opened from the bell: also say what comes after installing. */ forAlerts?: boolean }) {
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
          {forAlerts && (
            <li className="flex gap-3">
              <BellRing className="text-muted size-5 shrink-0" strokeWidth={1.6} />
              <span>
                Open Vednan from its <strong>new icon</strong>, sign in, tap the bell and switch the notifications on.
              </span>
            </li>
          )}
        </ol>
      )}
    </Modal>
  );
}
