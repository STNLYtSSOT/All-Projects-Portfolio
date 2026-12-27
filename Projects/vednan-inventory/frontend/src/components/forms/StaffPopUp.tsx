/**
 * Add or edit a staff member over the blurred page. Everyone added is an Admin, because
 * only administrators use the app; the other roles still exist in the API. Editing also
 * holds their password, and removing or giving back their access.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreateUserRequest, PASSWORD_ROLES, UpdateUserRequest, type User } from '@vednan/shared';
import { KeyRound, RotateCcw, UserMinus } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { api } from '../../lib/api.ts';
import { firstName } from '../../lib/names.ts';
import { useSession } from '../../lib/session.tsx';
import { applyServerErrors, Field } from '../ui/form.tsx';
import { PopUp } from '../ui/PopUp.tsx';
import { ChangePasswordDialog, PasswordInput, ResetPasswordDialog } from './PasswordDialogs.tsx';
import { ReasonDialog } from './ReasonDialog.tsx';

type Values = { name: string; greetingName: string; username: string; email: string; password: string };

const addResolver = ((values: Values, ctx: unknown, opts: never) => zodResolver(CreateUserRequest)({ ...values, role: 'admin' } as never, ctx as never, opts)) as unknown as Resolver<Values>;
const editResolver = ((values: Values, ctx: unknown, opts: never) => zodResolver(UpdateUserRequest)(values as never, ctx as never, opts)) as unknown as Resolver<Values>;

function StaffForm({ user, formId, onBusy, onSaved, unsaved }: { user?: User; formId: string; onBusy: (busy: boolean) => void; onSaved: (message: string) => void; unsaved: RefObject<(() => boolean) | null> }) {
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: user ? editResolver : addResolver, defaultValues: { name: user?.name ?? '', greetingName: user?.greetingName ?? '', username: user?.username ?? '', email: user?.email ?? '', password: '' } });
  const { errors: e, isDirty } = form.formState;
  useEffect(() => {
    unsaved.current = () => isDirty;
    return () => {
      unsaved.current = null;
    };
  }, [unsaved, isDirty]);
  const save = useMutation({
    mutationFn: async () => {
      const v = form.getValues();
      const email = v.email.trim() || null;
      if (user) await api('updateUser', { params: { id: user.id }, body: { name: v.name, greetingName: v.greetingName, email } });
      else await api('createUser', { body: { name: v.name, username: v.username, email, password: v.password, role: 'admin' } });
      return v.name.trim();
    },
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
    onSuccess: (name) => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['session'] });
      onSaved(user ? `${name} saved` : `${name} added. Give them their first password in person.`);
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError as never)),
  });
  return (
    <form id={formId} noValidate onSubmit={form.handleSubmit(() => save.mutate())} className="grid gap-4 sm:grid-cols-2">
      {formError && (
        <div role="alert" className="alert alert-error alert-soft sm:col-span-2">
          {formError}
        </div>
      )}
      <Field label="Full name" error={e.name?.message}>
        <input className="input w-full" autoComplete="off" autoFocus={!user} {...form.register('name')} />
      </Field>
      <Field label="Username" hint={user ? 'Used to sign in. It cannot be changed.' : 'Used to sign in'} error={e.username?.message}>
        <input className="input w-full font-mono" autoComplete="off" autoCapitalize="none" readOnly={Boolean(user)} disabled={Boolean(user)} {...(user ? { value: user.username } : form.register('username'))} />
      </Field>
      {user && (
        <Field label="Dashboard greeting" hint="The name after “Good morning”, for example NY. Leave it empty to use the first name." error={e.greetingName?.message}>
          <input className="input w-full" autoComplete="off" maxLength={20} {...form.register('greetingName')} />
        </Field>
      )}
      <Field label="Email" error={e.email?.message}>
        <input className="input w-full" type="email" autoComplete="off" {...form.register('email')} />
      </Field>
      {!user && (
        <Field label="First password" hint="At least 12 characters. They choose their own when they first sign in." error={e.password?.message}>
          <PasswordInput autoComplete="new-password" {...form.register('password')} />
        </Field>
      )}
    </form>
  );
}

function Row({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-muted text-xs">{text}</p>
      </div>
      {children}
    </div>
  );
}

function Access({ user, onDone }: { user: User; onDone: (message: string) => void }) {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const [dialog, setDialog] = useState<'change' | 'reset' | 'remove' | null>(null);
  const self = user.id === session?.user.id;
  const first = firstName(user.name);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['users'] });
  const giveBack = useMutation({
    mutationFn: () => api('enableUser', { params: { id: user.id } }),
    onSuccess: () => {
      refresh();
      onDone(`${user.name} can sign in again`);
    },
  });
  const password = PASSWORD_ROLES.includes(user.role);
  return (
    <>
      <div className="border-base-300 divide-base-300 mt-6 divide-y rounded-2xl border">
        {!user.isActive ? (
          <Row title="No access" text={giveBack.isError ? giveBack.error.message : `${first} cannot sign in. The reason is in the audit log.`}>
            <button type="button" className="btn btn-sm" disabled={giveBack.isPending} onClick={() => giveBack.mutate()}>
              <RotateCcw className="size-4" /> Give access back
            </button>
          </Row>
        ) : (
          <>
            {password && (
              <Row title="Password" text={self ? 'Change the one you sign in with.' : `Set a new one if ${first} forgot theirs.`}>
                <button type="button" className="btn btn-sm" onClick={() => setDialog(self ? 'change' : 'reset')}>
                  <KeyRound className="size-4" /> {self ? 'Change password' : 'Reset password'}
                </button>
              </Row>
            )}
            {!self && (
              <Row title="Access" text={`If ${first} leaves the clinic. Everything they recorded stays.`}>
                <button type="button" className="btn btn-sm text-error" onClick={() => setDialog('remove')}>
                  <UserMinus className="size-4" /> Remove access
                </button>
              </Row>
            )}
          </>
        )}
      </div>
      {dialog === 'change' && <ChangePasswordDialog onClose={() => setDialog(null)} />}
      {dialog === 'reset' && <ResetPasswordDialog user={user} onClose={() => setDialog(null)} />}
      <ReasonDialog
        open={dialog === 'remove'}
        onClose={() => setDialog(null)}
        title={`Remove ${user.name}’s access?`}
        careful
        example="Left the clinic"
        text={
          <>
            <p className="text-base-content font-medium">{first} is signed out straight away and cannot sign in.</p>
            <p className="mt-1">Everything they recorded stays. You can give access back later.</p>
          </>
        }
        confirm="Remove access"
        onConfirm={async (reason) => {
          await api('disableUser', { params: { id: user.id }, body: { reason } });
          refresh();
          onDone(`${user.name} no longer has access`);
        }}
      />
    </>
  );
}

export function StaffPopUp({ open, user, onClose, onDone }: { open: boolean; /** Leave out to add someone. */ user?: User; onClose: () => void; /** Finished: close it and say this. */ onDone: (message: string) => void }) {
  const formId = useId();
  const unsaved = useRef<(() => boolean) | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <PopUp
      open={open}
      onClose={onClose}
      compact
      title={user ? `Edit ${user.name}` : 'Add a staff member'}
      sub={user ? undefined : 'They will be an Admin, like everyone who uses the app.'}
      discard={{ question: 'Discard your changes?', needed: () => unsaved.current?.() ?? false }}
      footer={
        <div className="flex justify-end gap-2 pt-3">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form={formId} className="btn btn-neutral" disabled={busy}>
            {busy && <span className="loading loading-spinner loading-xs" />}
            {user ? 'Save' : 'Add staff'}
          </button>
        </div>
      }
    >
      {open && (
        <div className="p-4 sm:p-6">
          <StaffForm key={user?.id ?? 'new'} user={user} formId={formId} onBusy={setBusy} onSaved={onDone} unsaved={unsaved} />
          {user && <Access user={user} onDone={onDone} />}
        </div>
      )}
    </PopUp>
  );
}
