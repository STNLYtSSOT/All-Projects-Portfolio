import { AppShell } from '../components/shell/AppShell.tsx';
import { RequireAuth } from '../components/shell/RequireAuth.tsx';

export function AppRoot() {
  return (
    <RequireAuth>
      <AppShell />
    </RequireAuth>
  );
}
