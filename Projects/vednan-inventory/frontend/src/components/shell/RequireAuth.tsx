import type { Permission } from '@vednan/shared';
import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useCan, useSession } from '../../lib/session.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { ShieldX } from 'lucide-react';

const AccountSetup = lazy(() => import('../../pages/AccountSetup.tsx').then((m) => ({ default: m.AccountSetup })));

/** Sends signed-out visitors to sign-in (and back afterwards). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending } = useSession();
  const location = useLocation();
  if (isPending)
    return (
      <div className="grid min-h-dvh place-items-center">
        <span className="loading loading-dots loading-lg text-primary" aria-label="Loading" />
      </div>
    );
  if (!data) return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  if (data.setupNeeded?.length)
    return (
      <Suspense fallback={null}>
        <AccountSetup session={data} />
      </Suspense>
    );
  return <>{children}</>;
}

/** Hides a screen the role cannot use (the API refuses it anyway). */
export function RequirePermission({ needs, children }: { needs: readonly Permission[]; children: ReactNode }) {
  const { canAny } = useCan();
  if (!canAny(needs))
    return <EmptyState icon={ShieldX} title="Not available for your role" text="Ask an administrator if you need access to this screen." />;
  return <>{children}</>;
}
