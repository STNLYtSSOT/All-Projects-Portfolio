/** Changing your own password, and setting a new one for someone who forgot theirs. */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Password, type User } from '@vednan/shared';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api } from '../../lib/api.ts';
import { firstName } from '../../lib/names.ts';
import { applyServerErrors, Field, Modal } from '../ui/form.tsx';

const PASSWORD_HINT = 'At least 12 characters. A short sentence is easy to remember.';

/** A password box with an eye to check what was typed. */
export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <span className="input w-full pr-1">
      <input {...props} type={shown ? 'text' : 'password'} className="grow" autoCapitalize="none" spellCheck={false} />
      <button type="button" className="btn btn-ghost btn-circle btn-xs" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'}>
        <Icon className="size-4" />
      </button>
    </span>
  );
}

function Done({ title, text, onClose }: { title: string; text: ReactNode; onClose: () => void }) {
  return (
    <Modal
      open
      blur
      onClose={onClose}
      title={title}
      footer={
        <button type="button" className="btn btn-neutral" onClick={onClose}>
          Done
        </button>
      }
    >
      <div role="status" className="flex items-start gap-3 text-sm">
        <CheckCircle2 className="text-success size-5 shrink-0" />
        <p>{text}</p>
      </div>
    </Modal>
  );
}

function Buttons({ formId, busy, save, onClose }: { formId: string; busy: boolean; save: string; onClose: () => void }) {
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        Cancel
      </button>
      <button type="submit" form={formId} className="btn btn-neutral" disabled={busy}>
        {busy && <span className="loading loading-spinner loading-xs" />}
        {save}
      </button>
    </>
  );
}

const Own = z
  .object({ currentPassword: z.string().min(1, 'Enter your old password'), newPassword: Password, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'The two new passwords do not match' });

/** Mount it to open it, so nothing typed is ever kept. */
export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof Own>>({ resolver: zodResolver(Own), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  const save = useMutation({
    mutationFn: ({ currentPassword, newPassword }: z.infer<typeof Own>) => api('changePassword', { body: { currentPassword, newPassword } }),
    onError: (err) => setFormError(applyServerErrors(err, form.setError as never)),
  });
  const e = form.formState.errors;
  if (save.isSuccess) return <Done title="Password changed" text="Use your new password the next time you sign in. If you were signed in anywhere else, you have been signed out there." onClose={onClose} />;
  return (
    <Modal open blur onClose={onClose} title="Change your password" footer={<Buttons formId={formId} busy={save.isPending} save="Change password" onClose={onClose} />}>
      <form id={formId} noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-4">
        {formError && (
          <div role="alert" className="alert alert-error alert-soft">
            {formError}
          </div>
        )}
        <Field label="Old password" error={e.currentPassword?.message}>
          <PasswordInput autoComplete="current-password" autoFocus {...form.register('currentPassword')} />
        </Field>
        <Field label="New password" hint={PASSWORD_HINT} error={e.newPassword?.message}>
          <PasswordInput autoComplete="new-password" {...form.register('newPassword')} />
        </Field>
        <Field label="Confirm new password" error={e.confirm?.message}>
          <PasswordInput autoComplete="new-password" {...form.register('confirm')} />
        </Field>
      </form>
    </Modal>
  );
}

const Reset = z.object({ password: Password, newPhone: z.boolean() });

export function ResetPasswordDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof Reset>>({ resolver: zodResolver(Reset), defaultValues: { password: '', newPhone: false } });
  const save = useMutation({
    mutationFn: (body: z.infer<typeof Reset>) => api('resetUserSecret', { params: { id: user.id }, body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['users'] }),
    onError: (err) => setFormError(applyServerErrors(err, form.setError as never)),
  });
  const first = firstName(user.name);
  if (save.isSuccess) return <Done title="Password reset" text={`Give ${first} the new password in person. They choose their own when they next sign in.`} onClose={onClose} />;
  return (
    <Modal open blur onClose={onClose} title={`Reset ${user.name}’s password`} footer={<Buttons formId={formId} busy={save.isPending} save="Reset password" onClose={onClose} />}>
      <form id={formId} noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-4">
        <p className="text-muted text-sm">For when {first} has forgotten it. Their old password stops working, and they are signed out everywhere.</p>
        {formError && (
          <div role="alert" className="alert alert-error alert-soft">
            {formError}
          </div>
        )}
        <Field label="New password" hint={PASSWORD_HINT} error={form.formState.errors.password?.message}>
          <PasswordInput autoComplete="new-password" autoFocus {...form.register('password')} />
        </Field>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" className="checkbox checkbox-sm mt-0.5" {...form.register('newPhone')} />
          <span>
            They also lost or changed their phone
            <span className="text-muted block text-xs">They set up the 6-digit code again on the new one.</span>
          </span>
        </label>
      </form>
    </Modal>
  );
}
