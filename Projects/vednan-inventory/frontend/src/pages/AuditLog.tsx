/**
 * The audit log: who did what and when, one plain sentence each. The details, with
 * the old and new values, open over the blurred page. The log is append-only in the
 * database, so nothing here can be edited.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AUDIT_ACTIONS, type AuditAction, type AuditEntry } from '@vednan/shared';
import { ArrowRight, Check, ChevronRight, DatabaseBackup, Download, KeyRound, LogIn, LogOut, PackageCheck, PencilLine, Plus, RotateCcw, ScrollText, ShieldAlert, Trash2, UserCheck, UserCog, UserX, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader, Pager, Panel, PhoneFilters, SearchField, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { PopUp } from '../components/ui/PopUp.tsx';
import { api } from '../lib/api.ts';
import { ACTION_LABEL, auditDetails, auditPerson, auditSentence } from '../lib/audit.ts';
import { formatDateTime, formatFullDateTime } from '../lib/format.ts';
import { allUsers } from '../lib/lists.ts';

const LIMIT = 30;

const ICON: Record<AuditAction, LucideIcon> = {
  sign_in: LogIn,
  sign_in_failed: ShieldAlert,
  sign_out: LogOut,
  create: Plus,
  update: PencilLine,
  delete: Trash2,
  void: Trash2,
  receive: PackageCheck,
  approve: Check,
  reject: X,
  clear_cheque: Check,
  export: Download,
  backup: DatabaseBackup,
  restore: RotateCcw,
  disable: UserX,
  enable: UserCheck,
  lockout: ShieldAlert,
  reset_pin: KeyRound,
  role_change: UserCog,
};
const RED = new Set<AuditAction>(['sign_in_failed', 'lockout', 'delete', 'void', 'reject', 'disable']);

function ActionIcon({ action }: { action: AuditAction }) {
  const Icon = ICON[action];
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-full ${RED.has(action) ? 'bg-error/10 text-error' : 'bg-base-200 text-muted'}`}>
      <Icon className="size-4" />
    </span>
  );
}

function Sentence({ e }: { e: AuditEntry }) {
  return (
    <>
      <strong className="font-semibold">{auditPerson(e)}</strong> {auditSentence(e)}
    </>
  );
}

function Row({ e, onOpen }: { e: AuditEntry; onOpen: () => void }) {
  return (
    <li className="border-base-300 border-b last:border-0">
      <button type="button" className="hover:bg-base-200/50 flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left sm:gap-4 sm:px-5" onClick={onOpen} aria-haspopup="dialog">
        <ActionIcon action={e.action} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm">
            <Sentence e={e} />
          </span>
          <span className="text-muted block text-xs">{formatDateTime(e.at)}</span>
        </span>
        <ChevronRight className="text-muted size-4 shrink-0" />
      </button>
    </li>
  );
}

function Shown({ value, gone }: { value: string | string[] | null; gone?: boolean }) {
  if (value === null || !value.length) return <span className="text-muted">Nothing</span>;
  const tone = gone ? 'text-muted line-through' : '';
  if (typeof value === 'string') return <span className={`break-words ${tone}`}>{value}</span>;
  return (
    <ul className="space-y-1">
      {value.map((x, i) => (
        <li key={i} className={tone}>
          {x}
        </li>
      ))}
    </ul>
  );
}

function Details({ e }: { e: AuditEntry }) {
  const details = auditDetails(e);
  const edited = details.some((d) => 'to' in d);
  const about: [string, string | null][] = [
    ['When', formatFullDateTime(e.at)],
    ['Who', auditPerson(e)],
    ['Device', e.device],
    ['Network address', e.ip],
  ];
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex items-center gap-4">
        <ActionIcon action={e.action} />
        <p className="min-w-0">
          <Sentence e={e} />
        </p>
      </div>
      {details.length > 0 && (
        <section>
          <h4 className="mb-2 text-sm font-semibold">{edited ? 'What changed' : 'Details'}</h4>
          <dl className="border-base-300 divide-base-300 divide-y rounded-2xl border text-sm">
            {details.map((d) => (
              <div key={d.label} className="grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[10rem_1fr]">
                <dt className="text-muted">{d.label}</dt>
                <dd className="min-w-0">
                  {'value' in d ? (
                    <Shown value={d.value} />
                  ) : (
                    <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
                      <Shown value={d.from} gone />
                      <ArrowRight className="text-muted mt-0.5 size-4" aria-label="became" />
                      <Shown value={d.to} />
                    </div>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <dl className="bg-base-200/60 grid grid-cols-2 gap-x-6 gap-y-4 rounded-2xl p-4 text-sm sm:grid-cols-4">
        {about.map(
          ([label, value]) =>
            value && (
              <div key={label} className="min-w-0">
                <dt className="text-muted text-xs">{label}</dt>
                <dd className="mt-0.5 break-words">{value}</dd>
              </div>
            ),
        )}
      </dl>
    </div>
  );
}

function AuditScreen() {
  const { values, page, set } = useListParams(['q', 'user', 'action', 'from', 'to'] as const);
  const action = AUDIT_ACTIONS.find((a) => a === values.action);
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: allUsers });
  const query = { page, limit: LIMIT, q: values.q, userId: values.user, action, from: values.from, to: values.to };
  const list = useQuery({ queryKey: ['audit', query], queryFn: () => api('listAudit', { query }), placeholderData: keepPreviousData });
  const rows = list.data?.data ?? [];
  const [open, setOpen] = useState<AuditEntry | null>(null);
  return (
    <div>
      <PageHeader title="Audit log" sub="Who did what, and when. Click a line for the details. Nothing here can be edited or deleted." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField beside value={values.q} onChange={(q) => set({ q })} placeholder="Search person, supplier or product" />
        <PhoneFilters on={[values.user, action, values.from, values.to].filter(Boolean).length}>
          <select className="select select-sm bg-base-100 w-44 max-sm:w-full" value={values.user ?? ''} onChange={(e) => set({ user: e.target.value || undefined })} aria-label="Person">
            <option value="">Everyone</option>
            {users.data?.data.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <select className="select select-sm bg-base-100 w-44 max-sm:w-full" value={action ?? ''} onChange={(e) => set({ action: e.target.value || undefined })} aria-label="Action">
            <option value="">Any action</option>
            {AUDIT_ACTIONS.filter((a) => a !== 'void').map((a) => (
              <option key={a} value={a}>
                {ACTION_LABEL[a]}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <input type="date" className="input input-sm w-36 max-sm:min-w-0 max-sm:flex-1" aria-label="From" value={values.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
            <span className="text-muted text-sm">to</span>
            <input type="date" className="input input-sm w-36 max-sm:min-w-0 max-sm:flex-1" aria-label="To" value={values.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
          </div>
        </PhoneFilters>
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
              <Row key={e.id} e={e} onOpen={() => setOpen(e)} />
            ))}
          </ul>
        )}
      </Panel>
      {list.data && list.data.total > 0 && <Pager page={page} limit={LIMIT} total={list.data.total} onPage={(p) => set({ page: String(p) })} />}
      <PopUp open={open !== null} onClose={() => setOpen(null)} compact title="What happened">
        {open && <Details e={open} />}
      </PopUp>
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
