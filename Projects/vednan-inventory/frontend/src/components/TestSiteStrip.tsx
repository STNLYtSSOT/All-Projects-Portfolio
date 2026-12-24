import { FlaskConical } from 'lucide-react';

/** Only on the test site, so nobody mistakes it for the real one, or the other way round. */
export function TestSiteStrip() {
  if (import.meta.env.VITE_TEST_SITE !== 'true') return null;
  return (
    <p role="note" className="bg-warning text-warning-content flex items-center justify-center gap-2 px-4 py-1.5 text-center text-xs font-medium">
      <FlaskConical className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
      Test site. The records here are made up, and nothing you do changes the real ones.
    </p>
  );
}
