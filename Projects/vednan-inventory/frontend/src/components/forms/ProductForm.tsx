/** Add or edit a catalogue product. Validation is the shared contract schema. */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreateProductRequest, PRODUCT_FORMS, UNITS, type Product } from '@vednan/shared';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../lib/api.ts';
import { capitalise, unitLabel } from '../../lib/format.ts';
import { applyServerErrors, Field, Modal } from '../ui/form.tsx';

type In = z.input<typeof CreateProductRequest>;
type Out = z.output<typeof CreateProductRequest>;

const blank: In = { name: '', genericName: '', brand: '', strength: '', form: 'tablet', unit: 'tablet', packSize: 1, categoryId: '', reorderLevel: 0, reorderQty: 0, barcode: '', isControlled: false, storageNotes: '' };

export function ProductFormModal({ open, onClose, product, onSaved }: { open: boolean; onClose: () => void; product?: Product; onSaved?: (p: Product) => void }) {
  const qc = useQueryClient();
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api('listCategories'), enabled: open });
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<In, unknown, Out>({ resolver: zodResolver(CreateProductRequest), defaultValues: blank, mode: 'onTouched' });
  const { register, handleSubmit, reset, setError, formState } = form;
  const e = formState.errors;

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset(product ? { ...blank, ...product, genericName: product.genericName ?? '', brand: product.brand ?? '', strength: product.strength ?? '', barcode: product.barcode ?? '', storageNotes: product.storageNotes ?? '' } : blank);
  }, [open, product, reset]);

  const save = useMutation({
    mutationFn: (body: Out) => (product ? api('updateProduct', { params: { id: product.id }, body }) : api('createProduct', { body })),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['alerts'] });
      void qc.invalidateQueries({ queryKey: ['product', p.id] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      onSaved?.(p);
      onClose();
    },
    onError: (err) => setFormError(applyServerErrors(err, setError as never)),
  });

  return (
    <Modal
      blur
      open={open}
      onClose={onClose}
      title={product ? `Edit ${product.name}` : 'Add a product'}
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="product-form" className="btn btn-neutral" disabled={save.isPending}>
            {save.isPending && <span className="loading loading-spinner loading-xs" />}
            {product ? 'Save changes' : 'Add product'}
          </button>
        </>
      }
    >
      <form id="product-form" noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4 sm:grid-cols-2">
        {formError && <div className="alert alert-error alert-soft sm:col-span-2">{formError}</div>}
        <Field label="Name" error={e.name?.message} className="sm:col-span-2">
          <input className="input w-full" {...register('name')} placeholder="Paracetamol" autoFocus />
        </Field>
        <Field label="Generic name" error={e.genericName?.message}>
          <input className="input w-full" {...register('genericName')} placeholder="Optional" />
        </Field>
        <Field label="Strength" error={e.strength?.message}>
          <input className="input w-full" {...register('strength')} placeholder="500 mg" />
        </Field>
        <Field label="Form" error={e.form?.message}>
          <select className="select w-full" {...register('form')}>
            {PRODUCT_FORMS.map((f) => (
              <option key={f} value={f}>
                {capitalise(f)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Counted in" hint="The smallest unit you issue" error={e.unit?.message}>
          <select className="select w-full" {...register('unit')}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {capitalise(unitLabel(u))}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category" error={e.categoryId ? 'Choose a category' : undefined}>
          <select className="select w-full" {...register('categoryId')}>
            <option value="">Choose…</option>
            {categories.data
              ?.filter((c) => c.isActive || c.id === product?.categoryId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Pack size" hint="Units per box as supplied" error={e.packSize?.message}>
          <input className="input w-full" type="number" min={1} inputMode="numeric" {...register('packSize', { valueAsNumber: true })} />
        </Field>
        <Field label="Reorder level" hint="Warn when stock falls to this" error={e.reorderLevel?.message}>
          <input className="input w-full" type="number" min={0} inputMode="numeric" {...register('reorderLevel', { valueAsNumber: true })} />
        </Field>
        <Field label="Reorder quantity" hint="Usual amount to order" error={e.reorderQty?.message}>
          <input className="input w-full" type="number" min={0} inputMode="numeric" {...register('reorderQty', { valueAsNumber: true })} />
        </Field>
        <Field label="Barcode" error={e.barcode?.message}>
          <input className="input w-full font-mono" {...register('barcode')} placeholder="Optional" />
        </Field>
        <Field label="Brand" error={e.brand?.message}>
          <input className="input w-full" {...register('brand')} placeholder="Optional" />
        </Field>
        <Field label="Storage notes" error={e.storageNotes?.message} className="sm:col-span-2">
          <input className="input w-full" {...register('storageNotes')} placeholder="e.g. Keep between 2 and 8 °C" />
        </Field>
        <label className="label cursor-pointer gap-3 sm:col-span-2">
          <input type="checkbox" className="checkbox checkbox-sm" {...register('isControlled')} />
          <span className="text-base-content text-sm">Controlled drug (tracked more strictly)</span>
        </label>
      </form>
    </Modal>
  );
}
