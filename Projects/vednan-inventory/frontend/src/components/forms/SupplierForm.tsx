/** Add or edit a supplier. Validation is the shared contract schema. */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreateSupplierRequest, SUPPLIER_KINDS, type Supplier, type SupplierKind } from '@vednan/shared';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api } from '../../lib/api.ts';
import { SUPPLIER_KIND_LABEL } from '../../lib/format.ts';
import { applyServerErrors, Field, Modal } from '../ui/form.tsx';

/** Empty phone/email boxes mean "none" rather than "invalid". */
const Form = CreateSupplierRequest.extend({
  phone: z.preprocess((v) => (v === '' ? null : v), CreateSupplierRequest.shape.phone),
  email: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), CreateSupplierRequest.shape.email),
});
type In = z.input<typeof Form>;
type Out = z.output<typeof Form>;

const blank: In = { name: '', kind: 'medical', phone: '', email: '', address: '', tin: '', contactPerson: '', notes: '' };

export function SupplierFormModal({ open, onClose, supplier, kind = 'medical', onSaved }: { open: boolean; onClose: () => void; supplier?: Supplier; /** The list a new supplier goes on. */ kind?: SupplierKind; onSaved?: (s: Supplier) => void }) {
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, reset, setError, formState } = useForm<In, unknown, Out>({ resolver: zodResolver(Form), defaultValues: blank, mode: 'onTouched' });
  const e = formState.errors;

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset(
      supplier
        ? { name: supplier.name, kind: supplier.kind, phone: supplier.phone ?? '', email: supplier.email ?? '', address: supplier.address ?? '', tin: supplier.tin ?? '', contactPerson: supplier.contactPerson ?? '', notes: supplier.notes ?? '' }
        : { ...blank, kind },
    );
  }, [open, supplier, kind, reset]);

  const save = useMutation({
    mutationFn: (body: Out) => (supplier ? api('updateSupplier', { params: { id: supplier.id }, body }) : api('createSupplier', { body })),
    onSuccess: (s) => {
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      void qc.invalidateQueries({ queryKey: ['supplier', s.id] });
      onSaved?.(s);
      onClose();
    },
    onError: (err) => setFormError(applyServerErrors(err, setError as never)),
  });

  return (
    <Modal
      blur
      open={open}
      onClose={onClose}
      title={supplier ? `Edit ${supplier.name}` : 'Add a supplier'}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="supplier-form" className="btn btn-neutral" disabled={save.isPending}>
            {save.isPending && <span className="loading loading-spinner loading-xs" />}
            {supplier ? 'Save changes' : 'Add supplier'}
          </button>
        </>
      }
    >
      <form id="supplier-form" noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="grid grid-cols-2 gap-4 max-sm:gap-3">
        {formError && <div className="alert alert-error alert-soft col-span-2">{formError}</div>}
        <Field label="Name" error={e.name?.message} className="col-span-2">
          <input className="input w-full" {...register('name')} placeholder="e.g. Ernest Chemists" autoFocus />
        </Field>
        <Field label="Supplier list" error={e.kind?.message}>
          <select className="select w-full" {...register('kind')}>
            {SUPPLIER_KINDS.map((k) => (
              <option key={k} value={k}>
                {SUPPLIER_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Contact person" error={e.contactPerson?.message}>
          <input className="input w-full" {...register('contactPerson')} placeholder="Optional" />
        </Field>
        <Field label="Phone" error={e.phone?.message}>
          <input className="input w-full" type="tel" inputMode="tel" {...register('phone')} placeholder="024 123 4567" />
        </Field>
        <Field label="Email" error={e.email?.message}>
          <input className="input w-full" type="email" {...register('email')} placeholder="Optional" />
        </Field>
        <Field label="TIN" hint="GRA Taxpayer ID" error={e.tin?.message}>
          <input className="input w-full font-mono" {...register('tin')} placeholder="Optional" />
        </Field>
        <Field label="Address" error={e.address?.message}>
          <input className="input w-full" {...register('address')} placeholder="Optional" />
        </Field>
        <Field label="Notes" error={e.notes?.message} className="col-span-2">
          <textarea className="textarea w-full" rows={2} {...register('notes')} placeholder="Payment terms, delivery days…" />
        </Field>
      </form>
    </Modal>
  );
}
