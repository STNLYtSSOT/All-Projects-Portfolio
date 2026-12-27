/**
 * Users & settings: staff accounts, clinic details and alerts, and the reference
 * lists (banks, categories, locations). Each tab shows only to roles that can change it.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CATEGORY_KINDS, LOCATION_TYPES, ROLE_LABELS, type User } from '@vednan/shared';
import { CheckCircle2, PencilLine, Plus, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { StaffPopUp } from '../components/forms/StaffPopUp.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { Field } from '../components/ui/form.tsx';
import { WebAddressPanel } from '../components/WebAddress.tsx';
import { PageHeader, Panel, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { capitalise, formatDateTime } from '../lib/format.ts';
import { allUsers } from '../lib/lists.ts';
import { useCan, useSession } from '../lib/session.tsx';

/* ---------- Staff ---------- */

function UsersTab() {
  const { data: session } = useSession();
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: allUsers });
  const [open, setOpen] = useState<{ user?: User } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 8_000);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <Panel
      title="Staff accounts"
      action={
        <button type="button" className="btn btn-neutral btn-sm" onClick={() => setOpen({})}>
          <UserPlus className="size-4" /> Add staff
        </button>
      }
      bodyClass="p-0"
    >
      {users.isPending ? (
        <TableSkeleton rows={5} />
      ) : users.isError ? (
        <div className="alert alert-error alert-soft m-4">{users.error.message}</div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th className="hidden md:table-cell">Email</th>
              <th className="hidden sm:table-cell">Last signed in</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.data.data.map((u) => (
              <tr key={u.id} className={u.isActive ? undefined : 'text-muted'}>
                <td>
                  <span className="font-medium">{u.name}</span>
                  {u.id === session?.user.id && <span className="badge badge-xs badge-ghost ml-2">You</span>}
                  {/* Everyone is an Admin; say so when someone is not. */}
                  {u.role !== 'admin' && <span className="badge badge-xs badge-soft ml-2">{ROLE_LABELS[u.role]}</span>}
                  {!u.isActive && <span className="badge badge-xs badge-soft badge-error ml-2">No access</span>}
                  {u.isActive && u.lockedUntil && new Date(u.lockedUntil) > new Date() && <span className="badge badge-xs badge-soft badge-warning ml-2">Locked</span>}
                  <span className="text-muted block font-mono text-xs">{u.username}</span>
                </td>
                <td className="hidden text-sm md:table-cell">{u.email}</td>
                <td className="hidden text-sm whitespace-nowrap sm:table-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                <td className="text-right">
                  <button type="button" className="btn btn-sm" onClick={() => setOpen({ user: u })} aria-label={`Edit ${u.name}`}>
                    <PencilLine className="size-4" /> Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <StaffPopUp
        open={open !== null}
        user={open?.user}
        onClose={() => setOpen(null)}
        onDone={(message) => {
          setOpen(null);
          setDone(message);
        }}
      />
      {done && (
        <div className="toast toast-center bottom-20 z-20 lg:bottom-4">
          <div role="status" className="alert alert-success shadow-lg">
            <CheckCircle2 className="size-5" />
            <span className="whitespace-normal">{done}</span>
          </div>
        </div>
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
        <input className="input input-sm min-w-0 flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder={`New ${title.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '')}`} aria-label={`New ${title}`} />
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

type Tab = 'users' | 'clinic' | 'lists';

function SettingsScreen() {
  const { can } = useCan();
  const tabs = (
    [
      { id: 'users', label: 'Staff', show: can('users.manage') },
      { id: 'clinic', label: 'Clinic & alerts', show: can('settings.manage') },
      { id: 'lists', label: 'Banks, categories & locations', show: can('settings.manage') || can('catalogue.manage') },
    ] as const
  ).filter((t) => t.show);
  const { values, set } = useListParams(['tab'] as const);
  const tab: Tab = tabs.find((t) => t.id === values.tab)?.id ?? tabs[0]?.id ?? 'lists';
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Users & settings" sub="Who can sign in, and how the clinic is set up." />
      <div role="tablist" className="tabs tabs-border mb-4 max-sm:scroll-row max-sm:-mx-4 max-sm:flex-nowrap max-sm:px-2 max-sm:whitespace-nowrap max-sm:[&>.tab]:px-2.5 sm:mb-6">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} className={`tab ${t.id === tab ? 'tab-active' : ''}`} onClick={() => set({ tab: t.id === tabs[0]?.id ? undefined : t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'users' && <UsersTab />}
      {tab === 'clinic' && (
        <>
          <ClinicTab />
          <WebAddressPanel />
        </>
      )}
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
