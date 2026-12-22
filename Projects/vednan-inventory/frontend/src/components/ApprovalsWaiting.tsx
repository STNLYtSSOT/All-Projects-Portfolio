/** Dashboard notice for administrators: what others are waiting on them to approve. */
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../lib/api.ts';
import { plural } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

export function ApprovalsWaiting() {
  const { can } = useCan();
  const enabled = can('adjustments.approve') && can('records.void');
  const adjustments = useQuery({ queryKey: ['adjustments', 'pending-count'], queryFn: () => api('listAdjustments', { query: { status: 'pending', limit: 1 } }), enabled });
  const counts = useQuery({ queryKey: ['counts', 'pending-count'], queryFn: () => api('listCounts', { query: { status: 'submitted', limit: 1 } }), enabled });
  const voids = useQuery({ queryKey: ['void-requests', 'pending-count'], queryFn: () => api('listVoidRequests', { query: { status: 'pending', limit: 1 } }), enabled });
  const items = [
    { n: adjustments.data?.total ?? 0, one: 'adjustment', to: '/app/counts' },
    { n: counts.data?.total ?? 0, one: 'stock count', to: '/app/counts?tab=counts&cstatus=submitted' },
    { n: voids.data?.total ?? 0, one: 'void', to: '/app/counts?tab=voids' },
  ].filter((i) => i.n > 0);
  if (!enabled || !items.length) return null;
  return (
    <div className="border-base-300 bg-base-100 mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border px-5 py-3 text-sm">
      <span className="flex items-center gap-2 font-medium">
        <ClipboardCheck className="text-accent size-4.5" strokeWidth={1.7} /> Waiting for approval
      </span>
      {items.map((i) => (
        <Link key={i.to} to={i.to} className="link link-hover inline-flex items-center gap-1">
          {plural(i.n, i.one)} <ArrowRight className="size-3.5" />
        </Link>
      ))}
    </div>
  );
}
