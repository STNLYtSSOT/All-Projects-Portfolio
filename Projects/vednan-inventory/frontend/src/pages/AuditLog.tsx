/**
 * The audit log: who did what and when, with the before and after values.
 * It is append-only in the database, so nothing here can be edited.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AUDIT_ACTIONS, type AuditAction, type AuditEntry } from '@vednan/shared';
import { ChevronDown, ScrollText } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader, Pager, Panel, SearchField, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { api } from '../lib/api.ts';
import { capitalise, formatDateTime } from '../lib/format.ts';
import { ease } from '../lib/motion.ts';

const LIMIT = 30;

const ACTION_LABEL: Record<AuditAction, string> = {
  sign_in: 'Signed in',
  sign_in_failed: 'Failed sign-in',
  sign_out: 'Signed out',
  create: 'Created',
  update: 'Changed',
  delete: 'Deleted',
  void: 'Deleted', // before deleting became one step
  receive: 'Received',
  approve: 'Approved',
  reject: 'Rejected',
  clear_cheque: 'Cleared cheque',
  export: 'Exported',
  backup: 'Backup',
  restore: 'Restored',
  disable: 'Disabled',
  enable: 'Enabled',
  lockout: 'Locked out',
  reset_pin: 'Reset PIN or password',
  role_change: 'Changed role',
};

/** "unitCost" → "Unit cost", "locationId" → "Location". */
const fieldLabel = (k: string) => {
  if (k === 'voidedAt') return 'Deleted at';
  if (k === 'voidReason') return 'Reason';
  const words = k.replace(/Id$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const HIDDEN = new Set(['id', 'createdAt', 'updatedAt', 'createdBy', 'voidedBy', 'passwordHash', 'pinHash', 'mfaSecret']);

/** Only the fields that changed, so a long record reads as one or two lines. */
function changes(e: AuditEntry) {
  const before = e.before ?? {};
  const after = e.after ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !HIDDEN.has(k));
  return keys
    .map((k) => ({ key: k, before: before[k], after: after[k] }))
    .filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after))
    .slice(0, 30);
}

function show(v: unknown) {
  if (v === 'voided') return 'deleted';
  if (v === null || v === undefined || v === '') return <span className="text-muted">—</span>;
  if (Array.isArray(v) && v.every((x) => typeof x === 'string'))
    return v.length ? (
      <ul className="space-y-1">
        {v.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    ) : (
      <span className="text-muted">None</span>
    );
  if (typeof v === 'object') return <span className="font-mono text-xs break-all">{JSON.stringify(v)}</span>;
  return String(v);
}

function Row({ e }: { e: AuditEntry }) {
  const [open, setOpen] = useState(false);
  const diff = changes(e);
  const danger = e.action === 'sign_in_failed' || e.action === 'void' || e.action === 'delete' || e.action === 'reject';
  return (
    <li className="border-base-300 border-b last:border-0">
      <button type="button" className="hover:bg-base-200/50 flex w-full items-center gap-3 px-5 py-3 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={!diff.length}>
        <span className={`badge badge-sm badge-soft w-28 shrink-0 justify-center ${danger ? 'badge-error' : e.action.startsWith('sign') ? 'badge-ghost' : 'badge-neutral'}`}>{ACTION_LABEL[e.action]}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">
            <strong className="font-medium">{e.userName ?? 'System'}</strong> · {capitalise(e.entity.replace(/_/g, ' '))}
          </span>
          <span className="text-muted block text-xs">
            {formatDateTime(e.at)}
            {e.device ? ` · ${e.device}` : ''}
            {e.ip ? ` · ${e.ip}` : ''}
          </span>
        </span>
        {diff.length > 0 && <ChevronDown className={`text-muted size-4 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease }} className="overflow-hidden">
            <table className="table-xs bg-base-200/40 mx-5 mb-3 table w-[calc(100%-2.5rem)] rounded-xl">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Before</th>
                  <th>After</th>
                </tr>
              </thead>
              <tbody>
                {diff.map((c) => (
                  <tr key={c.key}>
                    <td className="text-xs">{fieldLabel(c.key)}</td>
                    <td>{show(c.before)}</td>
                    <td>{show(c.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function AuditScreen() {
  const { values, page, set } = useListParams(['q', 'user', 'action', 'from', 'to'] as const);
  const action = AUDIT_ACTIONS.find((a) => a === values.action);
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: () => api('listUsers', { query: { limit: 100 } }) });
  const query = { page, limit: LIMIT, q: values.q, userId: values.user, action, from: values.from, to: values.to };
  const list = useQuery({ queryKey: ['audit', query], queryFn: () => api('listAudit', { query }), placeholderData: keepPreviousData });
  const rows = list.data?.data ?? [];
  return (
    <div>
      <PageHeader title="Audit log" sub="Every change, sign-in and export, with who did it. Entries can never be edited or deleted." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField value={values.q} onChange={(q) => set({ q })} placeholder="Search person or record" />
        <select className="select select-sm bg-base-100 w-44" value={values.user ?? ''} onChange={(e) => set({ user: e.target.value || undefined })} aria-label="Person">
          <option value="">Everyone</option>
          {users.data?.data.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select className="select select-sm bg-base-100 w-44" value={action ?? ''} onChange={(e) => set({ action: e.target.value || undefined })} aria-label="Action">
          <option value="">Any action</option>
          {AUDIT_ACTIONS.filter((a) => a !== 'void').map((a) => (
            <option key={a} value={a}>
              {ACTION_LABEL[a]}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <input type="date" className="input input-sm w-36" aria-label="From" value={values.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
          <span className="text-muted text-sm">to</span>
          <input type="date" className="input input-sm w-36" aria-label="To" value={values.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
        </div>
      </div>
      <Panel bodyClass="p-0">
        {list.isPending ? (
          <TableSkeleton />
        ) : list.isError ? (
          <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={ScrollText} title="Nothing matches" text="Try a different person, action or date." />
          </div>
        ) : (
          <ul className={list.isPlaceholderData ? 'opacity-60' : undefined}>
            {rows.map((e) => (
              <Row key={e.id} e={e} />
            ))}
          </ul>
        )}
      </Panel>
      {list.data && list.data.total > 0 && <Pager page={page} limit={LIMIT} total={list.data.total} onPage={(p) => set({ page: String(p) })} />}
    </div>
  );
}

export function AuditLogPage() {
  return (
    <RequirePermission needs={['audit.view']}>
      <AuditScreen />
    </RequirePermission>
  );
}
