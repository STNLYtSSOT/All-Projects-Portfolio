import { AppShell } from '../components/shell/AppShell.tsx';
import { RequireAuth } from '../components/shell/RequireAuth.tsx';
import { useIdleSignOut } from '../lib/idle.ts';

export function AppRoot() {
  useIdleSignOut();
  return (
    <RequireAuth>
      <AppShell />
    </RequireAuth>
  );
}
