import { Hammer } from 'lucide-react';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import type { NavItem } from '../components/shell/nav.ts';

/** Screens not built yet show when they arrive, so the demo never dead-ends. */
export function PlaceholderPage({ item }: { item: NavItem }) {
  return <EmptyState icon={Hammer} title={`${item.label} is on its way`} text={`This screen is built on day ${item.day} of the plan. The menu, roles and data behind it are already in place.`} />;
}

export function GuardedPlaceholder({ item }: { item: NavItem }) {
  return (
    <RequirePermission needs={item.needs}>
      <PlaceholderPage item={item} />
    </RequirePermission>
  );
}
