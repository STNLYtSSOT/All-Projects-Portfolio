/**
 * Users & settings: staff accounts and roles, the devices allowed to use PIN
 * sign-in, clinic details and alerts, and the reference lists (banks,
 * categories, locations). Each tab shows only to roles that can change it.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CATEGORY_KINDS, CreateUserRequest, LOCATION_TYPES, PASSWORD_ROLES, ROLES, type CreateUserResponse, type Role, type User } from '@vednan/shared';
import { Copy, KeyRound, MonitorSmartphone, Plus, ShieldCheck, UserCog, UserMinus, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { applyServerErrors, Field, Modal } from '../components/ui/form.tsx';
import { PageHeader, Panel, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { capitalise, formatDateTime } from '../lib/format.ts';
import { useCan, useSession } from '../lib/session.tsx';

const ROLE_INFO: Record<Role, string> = {
  admin: 'Everything, including users, settings and approvals',
  manager: 'Everything except users, settings and approvals',
  storekeeper: 'Receives, issues and counts stock',
  accounts: 'Payments, cheques and the services register',
  viewer: 'Read-only, can export reports',
};

/* ---------- Users ---------- */

function SecretCard({ result, onDone }: { result: Pick<CreateUserResponse, 'temporaryPin' | 'temporaryPassword'> & { name: string }; onDone: () => void }) {
  const secret = result.temporaryPin ?? result.temporaryPassword ?? '';
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-sm">
        Give this to <strong>{result.name}</strong> in person. It is shown once, and they must change it the first time they sign in.
      </p>
      <div className="bg-base-200 flex items-center justify-between gap-3 rounded-xl p-4">
        <div>
          <p className="text-muted text-xs">{result.temporaryPin ? 'Temporary PIN' : 'Temporary password'}</p>
          <p className="font-mono text-2xl tracking-widest">{secret}</p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            void navigator.clipboard?.writeText(secret);
            setCopied(true);
          }}
        >
          <Copy className="size-4" /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="flex justify-end">
        <button type="button" className="btn btn-neutral" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

type UserIn = z.input<typeof CreateUserRequest>;

function UserDialog({ open, onClose, user }: { open: boolean; onClose: () => void; user?: User }) {
  const qc = useQueryClient();
  const [secret, setSecret] = useState<(Pick<CreateUserResponse, 'temporaryPin' | 'temporaryPassword'> & { name: string }) | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<UserIn, unknown, z.output<typeof CreateUserRequest>>({ resolver: zodResolver(CreateUserRequest), defaultValues: { name: '', username: '', email: '', role: 'storekeeper' } });
  useEffect(() => {
    if (!open) return;
    setSecret(null);
    setFormError(null);
    form.reset(user ? { name: user.name, username: user.username, email: user.email ?? '', role: user.role } : { name: '', username: '', email: '', role: 'storekeeper' });
  }, [open, user, form]);
  const save = useMutation({
    mutationFn: async (v: z.output<typeof CreateUserRequest>) => {
      const body = { ...v, email: v.email || null };
      if (user) {
        await api('updateUser', { params: { id: user.id }, body: { name: body.name, email: body.email, role: body.role } });
        return null;
      }
      return api('createUser', { body });
    },
    onSuccess: (res, v) => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      if (res) setSecret({ ...res, name: v.name });
      else onClose();
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError as never)),
  });
  const role = form.watch('role');
  const e = form.formState.errors;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={secret ? 'Account created' : user ? `Edit ${user.name}` : 'Add a staff member'}
      footer={
        !secret && (
          <>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" form="user-form" className="btn btn-neutral" disabled={save.isPending}>
              {save.isPending && <span className="loading loading-spinner loading-xs" />}
              {user ? 'Save' : 'Create account'}
            </button>
          </>
        )
      }
    >
      {secret ? (
        <SecretCard result={secret} onDone={onClose} />
      ) : (
        <form id="user-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-4">
          {formError && <div className="alert alert-error alert-soft">{formError}</div>}
          <Field label="Full name" error={e.name?.message}>
            <input className="input w-full" {...form.register('name')} autoFocus />
          </Field>
          <Field label="Username" hint="Used to sign in" error={e.username?.message}>
            <input className="input w-full font-mono" {...form.register('username')} disabled={Boolean(user)} autoCapitalize="none" />
          </Field>
          <fieldset>
            <legend className="fieldset-legend pb-1 text-[13px] font-medium">Role</legend>
            <div className="grid gap-2">
              {ROLES.map((r) => (
                <label key={r} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${role === r ? 'border-neutral bg-base-200' : 'border-base-300'}`}>
                  <input type="radio" className="radio radio-sm mt-0.5" value={r} {...form.register('role')} />
                  <span>
                    <span className="block text-sm font-medium">{capitalise(r)}</span>
                    <span className="text-muted block text-xs">
                      {ROLE_INFO[r]}. Signs in with {PASSWORD_ROLES.includes(r) ? 'a password and 2FA' : 'a 6-digit PIN on an approved device'}.
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field label={PASSWORD_ROLES.includes(role) ? 'Email' : 'Email (optional)'} error={e.email?.message}>
            <input className="input w-full" type="email" {...form.register('email')} />
          </Field>
        </form>
      )}
    </Modal>
  );
}

function UsersTab() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: () => api('listUsers', { query: { limit: 100 } }) });
  const [dialog, setDialog] = useState<{ kind: 'new' } | { kind: 'edit'; user: User } | null>(null);
  const [secret, setSecret] = useState<(Pick<CreateUserResponse, 'temporaryPin' | 'temporaryPassword'> & { name: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = useMutation({
    mutationFn: async ({ user, action }: { user: User; action: 'disable' | 'enable' | 'reset' }) => {
      if (action === 'disable') return api('disableUser', { params: { id: user.id } });
      if (action === 'enable') return api('enableUser', { params: { id: user.id } });
      const r = await api('resetUserSecret', { params: { id: user.id } });
      setSecret({ ...r, name: user.name });
      return r;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['users'] }),
    onError: (err) => setError(isApiError(err) ? err.message : 'Something went wrong.'),
  });
  return (
    <Panel
      title="Staff accounts"
      action={
        <button type="button" className="btn btn-neutral btn-sm" onClick={() => setDialog({ kind: 'new' })}>
          <UserPlus className="size-4" /> Add staff
        </button>
      }
      bodyClass="p-0"
    >
      {error && <div className="alert alert-error alert-soft m-4">{error}</div>}
      {users.isPending ? (
        <TableSkeleton rows={5} />
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th className="hidden md:table-cell">Sign-in</th>
                <th className="hidden lg:table-cell">Last signed in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.data?.data.map((u) => {
                const self = u.id === session?.user.id;
                return (
                  <tr key={u.id} className={u.isActive ? undefined : 'text-muted'}>
                    <td>
                      <span className="font-medium">{u.name}</span>
                      {self && <span className="badge badge-xs badge-ghost ml-2">You</span>}
                      <span className="text-muted block font-mono text-xs">{u.username}</span>
                    </td>
                    <td>{capitalise(u.role)}</td>
                    <td className="hidden text-sm md:table-cell">
                      {PASSWORD_ROLES.includes(u.role) ? (
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="size-3.5" /> Password{u.mfaEnabled ? ' + 2FA' : ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <KeyRound className="size-3.5" /> PIN
                        </span>
                      )}
                      {!u.isActive && <span className="badge badge-xs badge-soft badge-error ml-2">Disabled</span>}
                      {u.lockedUntil && new Date(u.lockedUntil) > new Date() && <span className="badge badge-xs badge-soft badge-warning ml-2">Locked</span>}
                    </td>
                    <td className="hidden text-sm whitespace-nowrap lg:table-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                    <td className="text-right">
                      <div className="flex flex-col items-end gap-0.5 whitespace-nowrap sm:flex-row sm:justify-end">
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => setDialog({ kind: 'edit', user: u })}>
                        <UserCog className="size-3.5" /> Edit
                      </button>
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => act.mutate({ user: u, action: 'reset' })} disabled={!u.isActive}>
                        <KeyRound className="size-3.5" /> New {PASSWORD_ROLES.includes(u.role) ? 'password' : 'PIN'}
                      </button>
                      {!self && (
                        <button type="button" className={`btn btn-ghost btn-xs ${u.isActive ? 'text-error' : ''}`} onClick={() => act.mutate({ user: u, action: u.isActive ? 'disable' : 'enable' })}>
                          <UserMinus className="size-3.5" /> {u.isActive ? 'Disable' : 'Enable'}
                        </button>
                      )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <UserDialog open={dialog !== null} onClose={() => setDialog(null)} user={dialog?.kind === 'edit' ? dialog.user : undefined} />
      <Modal open={secret !== null} onClose={() => setSecret(null)} title="New sign-in secret">
        {secret && <SecretCard result={secret} onDone={() => setSecret(null)} />}
      </Modal>
    </Panel>
  );
}

/* ---------- Devices ---------- */

function DevicesTab() {
  const qc = useQueryClient();
  const devices = useQuery({ queryKey: ['devices'], queryFn: () => api('listDevices', { query: { limit: 100 } }) });
  const act = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => (approve ? api('approveDevice', { params: { id } }) : api('revokeDevice', { params: { id } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['devices'] }),
  });
  return (
    <Panel title="Devices allowed to use PIN sign-in" bodyClass="p-0">
      <p className="text-muted border-base-300 border-b px-5 py-3 text-sm">Staff with a PIN can only sign in on a device an administrator has approved here. A new device asks for approval the first time it is used.</p>
      {devices.isPending ? (
        <TableSkeleton rows={3} />
      ) : (
        <ul className="divide-base-300 divide-y">
          {devices.data?.data.map((d) => {
            const state = d.revokedAt ? 'Withdrawn' : d.approved ? 'Approved' : 'Waiting for approval';
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <MonitorSmartphone className="text-muted size-5" strokeWidth={1.5} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{d.name}</p>
                  <p className="text-muted text-xs">
                    {d.userName} · {d.lastSeenAt ? `last used ${formatDateTime(d.lastSeenAt)}` : 'never used'}
                  </p>
                </div>
                <span className={`badge badge-sm badge-soft ${d.revokedAt ? 'badge-ghost' : d.approved ? 'badge-success' : 'badge-warning'}`}>{state}</span>
                {d.approved && !d.revokedAt ? (
                  <button type="button" className="btn btn-ghost btn-xs text-error" onClick={() => act.mutate({ id: d.id, approve: false })}>
                    Withdraw
                  </button>
                ) : (
                  <button type="button" className="btn btn-neutral btn-xs" onClick={() => act.mutate({ id: d.id, approve: true })}>
                    Approve
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/* ---------- Clinic settings ---------- */

function ClinicTab() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api('getSettings') });
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const [draft, setDraft] = useState<{ clinicName: string; clinicPhone: string; clinicAddress: string; idle: string; days: string; emails: string; lowStock: boolean; loc: string } | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const s = settings.data;
    if (s && !draft)
      setDraft({ clinicName: s.clinicName, clinicPhone: s.clinicPhone ?? '', clinicAddress: s.clinicAddress ?? '', idle: String(s.sessionIdleMinutes), days: s.expiryWarningDays.join(', '), emails: s.alertEmails.join(', '), lowStock: s.lowStockEmailEnabled, loc: s.defaultLocationId });
  }, [settings.data, draft]);
  const save = useMutation({
    mutationFn: () =>
      api('updateSettings', {
        body: {
          clinicName: draft!.clinicName,
          clinicPhone: draft!.clinicPhone || null,
          clinicAddress: draft!.clinicAddress || null,
          sessionIdleMinutes: Number(draft!.idle),
          expiryWarningDays: draft!.days
            .split(',')
            .map((x) => Number(x.trim()))
            .filter((n) => n > 0)
            .sort((a, b) => a - b),
          alertEmails: draft!.emails
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
          lowStockEmailEnabled: draft!.lowStock,
          defaultLocationId: draft!.loc,
        },
      }),
    onSuccess: () => {
      setSaved(true);
      void qc.invalidateQueries({ queryKey: ['settings'] });
    },
  });
  if (!draft) return <div className="skeleton h-80 rounded-2xl" />;
  const fields = isApiError(save.error) ? save.error.fields : {};
  const up = (patch: Partial<typeof draft>) => {
    setSaved(false);
    setDraft({ ...draft, ...patch });
  };
  return (
    <Panel title="Clinic and alerts">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          save.mutate();
        }}
      >
        {save.isError && <div className="alert alert-error alert-soft sm:col-span-2">{save.error.message}</div>}
        <Field label="Clinic name" error={fields.clinicName?.[0]}>
          <input className="input w-full" value={draft.clinicName} onChange={(e) => up({ clinicName: e.target.value })} />
        </Field>
        <Field label="Phone" error={fields.clinicPhone?.[0]}>
          <input className="input w-full" value={draft.clinicPhone} onChange={(e) => up({ clinicPhone: e.target.value })} />
        </Field>
        <Field label="Address" error={fields.clinicAddress?.[0]} className="sm:col-span-2">
          <input className="input w-full" value={draft.clinicAddress} onChange={(e) => up({ clinicAddress: e.target.value })} />
        </Field>
        <Field label="Expiry warnings (days)" hint="Up to three, e.g. 30, 60, 90" error={fields.expiryWarningDays?.[0]}>
          <input className="input w-full" value={draft.days} onChange={(e) => up({ days: e.target.value })} />
        </Field>
        <Field label="Sign out after idle (minutes)" error={fields.sessionIdleMinutes?.[0]}>
          <input className="input w-full" type="number" min={5} max={240} value={draft.idle} onChange={(e) => up({ idle: e.target.value })} />
        </Field>
        <Field label="Alert emails" hint="Comma separated" error={fields.alertEmails?.[0] ?? Object.entries(fields).find(([k]) => k.startsWith('alertEmails'))?.[1]?.[0]} className="sm:col-span-2">
          <input className="input w-full" value={draft.emails} onChange={(e) => up({ emails: e.target.value })} />
        </Field>
        <Field label="Default store">
          <select className="select w-full" value={draft.loc} onChange={(e) => up({ loc: e.target.value })}>
            {locations.data?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        <label className="label cursor-pointer gap-3 self-end pb-2">
          <input type="checkbox" className="toggle toggle-sm" checked={draft.lowStock} onChange={(e) => up({ lowStock: e.target.checked })} />
          <span className="text-base-content text-sm">Daily email of low and expiring stock</span>
        </label>
        <div className="flex items-center justify-end gap-3 sm:col-span-2">
          {saved && <span className="text-success text-sm">Saved</span>}
          <button type="submit" className="btn btn-neutral" disabled={save.isPending}>
            {save.isPending && <span className="loading loading-spinner loading-xs" />}
            Save settings
          </button>
        </div>
      </form>
    </Panel>
  );
}

/* ---------- Reference lists ---------- */

function ListEditor({ title, items, kinds, onAdd, onToggle }: { title: string; items: { id: string; name: string; isActive: boolean; kind?: string }[]; kinds?: readonly string[]; onAdd: (name: string, kind?: string) => Promise<unknown>; onToggle: (id: string, isActive: boolean) => Promise<unknown> }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState(kinds?.[0] ?? '');
  const [error, setError] = useState<string | null>(null);
  return (
    <Panel title={title} bodyClass="p-0">
      <form
        className="border-base-300 flex gap-2 border-b p-3"
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (!name.trim()) return;
          try {
            await onAdd(name.trim(), kind || undefined);
            setName('');
            setError(null);
          } catch (err) {
            setError(isApiError(err) ? err.message : 'Could not add');
          }
        }}
      >
        <input className="input input-sm flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder={`New ${title.toLowerCase().replace(/s$/, '')}`} aria-label={`New ${title}`} />
        {kinds && (
          <select className="select select-sm w-32" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
            {kinds.map((k) => (
              <option key={k} value={k}>
                {capitalise(k)}
              </option>
            ))}
          </select>
        )}
        <button type="submit" className="btn btn-sm" aria-label={`Add ${title}`}>
          <Plus className="size-4" />
        </button>
      </form>
      {error && <p className="text-error px-4 pt-2 text-sm">{error}</p>}
      <ul className="divide-base-300 max-h-80 divide-y overflow-auto">
        {items.map((i) => (
          <li key={i.id} className={`flex items-center gap-2 px-4 py-2 text-sm ${i.isActive ? '' : 'text-muted line-through'}`}>
            <span className="flex-1">{i.name}</span>
            {i.kind && <span className="badge badge-xs badge-ghost">{i.kind}</span>}
            <input type="checkbox" className="toggle toggle-xs" checked={i.isActive} onChange={(e) => void onToggle(i.id, e.target.checked)} aria-label={`${i.name} in use`} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ListsTab() {
  const qc = useQueryClient();
  const { can } = useCan();
  const banks = useQuery({ queryKey: ['banks'], queryFn: () => api('listBanks') });
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api('listCategories') });
  const locs = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const after = (k: string) => () => void qc.invalidateQueries({ queryKey: [k] });
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {can('settings.manage') && (
        <ListEditor
          title="Banks"
          items={banks.data ?? []}
          onAdd={(name) => api('createBank', { body: { name } }).then(after('banks'))}
          onToggle={(id, isActive) => api('updateBank', { params: { id }, body: { isActive } }).then(after('banks'))}
        />
      )}
      {can('catalogue.manage') && (
        <>
          <ListEditor
            title="Categories"
            kinds={CATEGORY_KINDS}
            items={cats.data ?? []}
            onAdd={(name, kind) => api('createCategory', { body: { name, kind: kind as (typeof CATEGORY_KINDS)[number] } }).then(after('categories'))}
            onToggle={(id, isActive) => api('updateCategory', { params: { id }, body: { isActive } }).then(after('categories'))}
          />
          <ListEditor
            title="Locations"
            kinds={LOCATION_TYPES}
            items={(locs.data ?? []).map((l) => ({ ...l, kind: l.type }))}
            onAdd={(name, kind) => api('createLocation', { body: { name, type: kind as (typeof LOCATION_TYPES)[number] } }).then(after('locations'))}
            onToggle={(id, isActive) => api('updateLocation', { params: { id }, body: { isActive } }).then(after('locations'))}
          />
        </>
      )}
    </div>
  );
}

type Tab = 'users' | 'devices' | 'clinic' | 'lists';

function SettingsScreen() {
  const { can } = useCan();
  const tabs = (
    [
      { id: 'users', label: 'Staff', show: can('users.manage') },
      { id: 'devices', label: 'Devices', show: can('devices.manage') },
      { id: 'clinic', label: 'Clinic & alerts', show: can('settings.manage') },
      { id: 'lists', label: 'Banks, categories & locations', show: can('settings.manage') || can('catalogue.manage') },
    ] as const
  ).filter((t) => t.show);
  const { values, set } = useListParams(['tab'] as const);
  const tab: Tab = tabs.find((t) => t.id === values.tab)?.id ?? tabs[0]?.id ?? 'lists';
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Users & settings" sub="Who can sign in, on which devices, and how the clinic is set up." />
      <div role="tablist" className="tabs tabs-border mb-6">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} className={`tab ${t.id === tab ? 'tab-active' : ''}`} onClick={() => set({ tab: t.id === tabs[0]?.id ? undefined : t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'users' && <UsersTab />}
      {tab === 'devices' && <DevicesTab />}
      {tab === 'clinic' && <ClinicTab />}
      {tab === 'lists' && <ListsTab />}
    </div>
  );
}

export function SettingsPage() {
  return (
    <RequirePermission needs={['users.manage', 'settings.manage', 'catalogue.manage']}>
      <SettingsScreen />
    </RequirePermission>
  );
}
