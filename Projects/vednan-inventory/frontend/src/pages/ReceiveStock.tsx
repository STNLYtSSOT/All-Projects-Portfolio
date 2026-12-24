/**
 * New invoice for any register. For medication it also creates the batches
 * and puts the stock on the shelf in one step ("receive now"), or leaves a
 * draft to receive when the delivery arrives.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreateInvoiceRequest, formatGHS, fromPesewas, toPesewas, type CreateInvoiceParsed, type ProductListItem, type Register } from '@vednan/shared';
import { ArrowLeft, PackagePlus, Plus, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { PaymentFields, paymentDefaults, type PaymentDraft } from '../components/forms/PaymentFields.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { applyServerErrors, Field } from '../components/ui/form.tsx';
import { PageHeader, Panel, Segmented } from '../components/ui/list.tsx';
import { api } from '../lib/api.ts';
import { REGISTER_LABEL, todayIso, unitLabel } from '../lib/format.ts';
import { ease } from '../lib/motion.ts';
import { useCan } from '../lib/session.tsx';
import { ShieldX } from 'lucide-react';

type LineDraft = { productId: string; description: string; qty: number; unitCost: string; batchNo: string; expiryDate: string };
type FormValues = {
  register: Register;
  supplierId: string;
  invoiceNo: string;
  invoiceDate: string;
  notes: string;
  lines: LineDraft[];
  receiveNow: boolean;
  locationId: string;
  payNow: boolean;
  payment: PaymentDraft;
};

const blankLine: LineDraft = { productId: '', description: '', qty: 1, unitCost: '', batchNo: '', expiryDate: '' };
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

/** Form boxes hold '' for "nothing"; the contract wants null or a missing key. */
function toRequest(v: FormValues): unknown {
  const nul = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    register: v.register,
    supplierId: nul(v.supplierId),
    invoiceNo: nul(v.invoiceNo),
    invoiceDate: v.invoiceDate,
    notes: nul(v.notes),
    lines: v.lines.map((l) => ({
      productId: v.register === 'service' ? null : nul(l.productId),
      description: l.description,
      qty: Number.isFinite(l.qty) ? l.qty : 0,
      unitCost: l.unitCost.trim(),
      batchNo: v.register === 'medication' ? nul(l.batchNo) : null,
      expiryDate: v.register === 'medication' ? nul(l.expiryDate) : null,
    })),
    receiveIntoLocationId: v.register === 'medication' && v.receiveNow ? nul(v.locationId) : null,
    payments: v.payNow
      ? [
          {
            amount: v.payment.amount.trim(),
            method: v.payment.method,
            paidOn: v.payment.paidOn,
            bankId: nul(v.payment.bankId),
            chequeNo: nul(v.payment.chequeNo),
            chequeDate: nul(v.payment.chequeDate),
            momoRef: nul(v.payment.momoRef),
            transferRef: nul(v.payment.transferRef),
          },
        ]
      : [],
  };
}

/** Validate with the shared contract, then map its error paths onto the form's names. */
const schema = z.preprocess((v) => toRequest(v as FormValues), CreateInvoiceRequest);
const baseResolver = zodResolver(schema as never) as unknown as Resolver<FormValues, unknown, CreateInvoiceParsed>;
const resolver: Resolver<FormValues, unknown, CreateInvoiceParsed> = async (values, ctx, opts) => {
  const r = await baseResolver(values, ctx, opts);
  const errs = r.errors as Record<string, unknown>;
  if (errs.receiveIntoLocationId) errs.locationId = errs.receiveIntoLocationId;
  if (Array.isArray(errs.payments) && errs.payments[0]) errs.payment = errs.payments[0];
  else if (errs.payments && !Array.isArray(errs.payments)) errs.payment = { amount: errs.payments };
  return r;
};

function productText(p: ProductListItem) {
  return [p.name, p.strength].filter(Boolean).join(' ');
}

function Line({ i, form, products, remove, canRemove }: { i: number; form: ReturnType<typeof useForm<FormValues, unknown, CreateInvoiceParsed>>; products: ProductListItem[]; remove: () => void; canRemove: boolean }) {
  const { register, setValue, formState, control } = form;
  const reg = useWatch({ control, name: 'register' });
  const line = useWatch({ control, name: `lines.${i}` });
  const e = formState.errors.lines?.[i];
  const product = products.find((p) => p.id === line?.productId);
  const total = MONEY.test(line?.unitCost ?? '') && line?.qty > 0 ? fromPesewas(Math.round(toPesewas(line.unitCost) * line.qty)) : null;
  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2, ease }} className="border-base-300 bg-base-100 rounded-2xl border p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-muted font-mono text-[11px] tracking-wider uppercase">Line {i + 1}</span>
        {canRemove && (
          <button type="button" className="btn btn-ghost btn-xs text-muted" onClick={remove} aria-label={`Remove line ${i + 1}`}>
            <Trash2 className="size-3.5" /> Remove
          </button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-6">
        {reg !== 'service' && (
          <Field label={reg === 'medication' ? 'Product' : 'Product (optional)'} error={e?.productId?.message} className="sm:col-span-3">
            <select
              className="select w-full"
              {...register(`lines.${i}.productId`, {
                onChange: (ev: { target: { value: string } }) => {
                  const p = products.find((x) => x.id === ev.target.value);
                  if (p) setValue(`lines.${i}.description`, productText(p), { shouldValidate: formState.isSubmitted });
                },
              })}
            >
              <option value="">{reg === 'medication' ? 'Choose…' : 'Not a stock item'}</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {productText(p)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Description" error={e?.description?.message} className={reg === 'service' ? 'sm:col-span-6' : 'sm:col-span-3'}>
          <input className="input w-full" {...register(`lines.${i}.description`)} placeholder={reg === 'service' ? 'e.g. Night duty allowance, December' : 'As on the invoice'} />
        </Field>
        <Field label={product ? `Quantity (${unitLabel(product.unit)})` : 'Quantity'} error={e?.qty?.message} className="sm:col-span-2">
          <input className="input w-full" type="number" min={1} inputMode="numeric" {...register(`lines.${i}.qty`, { valueAsNumber: true })} />
        </Field>
        <Field label={product ? `Cost per ${product.unit} (GH₵)` : 'Unit cost (GH₵)'} error={e?.unitCost?.message} className="sm:col-span-2">
          <input className="input w-full" inputMode="decimal" {...register(`lines.${i}.unitCost`)} placeholder="0.00" />
        </Field>
        <div className="sm:col-span-2">
          <span className="fieldset-legend pb-1 text-[13px] font-medium">Line total</span>
          <p className="bg-base-200 flex h-10 items-center rounded-[var(--radius-field)] px-3 font-medium tabular-nums">{total ? formatGHS(total) : '—'}</p>
        </div>
        {reg === 'medication' && (
          <>
            <Field label="Batch number" error={e?.batchNo?.message} className="sm:col-span-3">
              <input className="input w-full font-mono uppercase" {...register(`lines.${i}.batchNo`)} placeholder="As printed on the pack" />
            </Field>
            <Field label="Expiry date" error={e?.expiryDate?.message} className="sm:col-span-3">
              <input className="input w-full" type="date" min={todayIso()} {...register(`lines.${i}.expiryDate`)} />
            </Field>
          </>
        )}
      </div>
    </motion.li>
  );
}

function ReceiveForm({ registers }: { registers: Register[] }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useCan();
  const [sp] = useSearchParams();
  const startRegister = registers.find((r) => r === sp.get('register')) ?? registers[0]!;
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<FormValues, unknown, CreateInvoiceParsed>({
    resolver,
    defaultValues: { register: startRegister, supplierId: sp.get('supplier') ?? '', invoiceNo: '', invoiceDate: todayIso(), notes: '', lines: [blankLine], receiveNow: true, locationId: '', payNow: false, payment: paymentDefaults() },
  });
  const { register, control, handleSubmit, setValue, setError, formState } = form;
  const lines = useFieldArray({ control, name: 'lines' });
  const reg = useWatch({ control, name: 'register' });
  const receiveNow = useWatch({ control, name: 'receiveNow' });
  const payNow = useWatch({ control, name: 'payNow' });
  const watchedLines = useWatch({ control, name: 'lines' });

  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => api('listProducts', { query: { limit: 100, active: 'true' } }) });
  const suppliers = useQuery({ queryKey: ['suppliers', 'picker'], queryFn: () => api('listSuppliers', { query: { limit: 100, active: 'true' } }) });
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });

  useEffect(() => {
    const first = locations.data?.find((l) => l.isActive);
    if (first && !form.getValues('locationId')) setValue('locationId', first.id);
  }, [locations.data, form, setValue]);

  const kind = reg === 'medication' ? 'medical' : reg;
  const supplierOptions = useMemo(() => {
    const all = suppliers.data?.data ?? [];
    return [...all.filter((s) => s.kind === kind), ...all.filter((s) => s.kind !== kind)];
  }, [suppliers.data, kind]);

  const total = (watchedLines ?? []).reduce((s, l) => s + (MONEY.test(l.unitCost ?? '') && l.qty > 0 ? Math.round(toPesewas(l.unitCost) * l.qty) : 0), 0);
  useEffect(() => {
    if (payNow && !form.getFieldState('payment.amount').isDirty) setValue('payment.amount', total ? fromPesewas(total) : '');
  }, [payNow, total, form, setValue]);

  const save = useMutation({
    mutationFn: (body: CreateInvoiceParsed) => api('createInvoice', { body }),
    onSuccess: (inv) => {
      for (const k of ['invoices', 'products', 'product', 'dashboard', 'suppliers', 'supplier', 'payments', 'cheques']) void qc.invalidateQueries({ queryKey: [k] });
      navigate(`/app/registers/${inv.id}`, { state: { created: true } });
    },
    onError: (err) => {
      setFormError(applyServerErrors(err, setError as never));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  const e = formState.errors;
  const linesError = (e.lines as { message?: string; root?: { message?: string } } | undefined)?.root?.message ?? (e.lines as { message?: string } | undefined)?.message;
  const submitLabel = reg === 'medication' ? (receiveNow ? 'Save and receive into stock' : 'Save as waiting to receive') : 'Save to register';

  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-6">
      {formError && <div className="alert alert-error alert-soft">{formError}</div>}

      <Panel title="Invoice">
        <div className="grid gap-4 sm:grid-cols-2">
          {registers.length > 1 && (
            <div className="sm:col-span-2">
              <span className="fieldset-legend pb-1 text-[13px] font-medium">Register</span>
              <Segmented<Register> label="Register" value={reg} onChange={(r) => r && setValue('register', r)} options={registers.map((r) => ({ value: r, label: REGISTER_LABEL[r] }))} />
            </div>
          )}
          <Field label={reg === 'service' ? 'Paid to (optional)' : 'Supplier'} error={e.supplierId?.message}>
            <select className="select w-full" {...register('supplierId')}>
              <option value="">{reg === 'service' ? 'Staff or other' : 'Choose…'}</option>
              {supplierOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={reg === 'service' ? 'Reference (optional)' : 'Invoice number'} error={e.invoiceNo?.message}>
            <input className="input w-full font-mono" {...register('invoiceNo')} placeholder={reg === 'service' ? 'Voucher no.' : 'INV-1234'} />
          </Field>
          <Field label="Date" error={e.invoiceDate?.message}>
            <input className="input w-full" type="date" max={todayIso()} {...register('invoiceDate')} />
          </Field>
          <Field label="Notes" error={e.notes?.message}>
            <input className="input w-full" {...register('notes')} placeholder="Optional" />
          </Field>
        </div>
      </Panel>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <h3 className="text-[15px] font-semibold">{reg === 'service' ? 'What was paid for' : 'Items'}</h3>
          {linesError && <span className="text-error text-sm">{linesError}</span>}
        </div>
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {lines.fields.map((f, i) => (
              <Line key={f.id} i={i} form={form} products={products.data?.data ?? []} remove={() => lines.remove(i)} canRemove={lines.fields.length > 1} />
            ))}
          </AnimatePresence>
        </ul>
        <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => lines.append(blankLine)}>
          <Plus className="size-4" /> Add another line
        </button>
      </section>

      {reg === 'medication' && (
        <Panel title="Receiving">
          <label className="label cursor-pointer gap-3">
            <input type="checkbox" className="toggle toggle-sm" {...register('receiveNow')} />
            <span className="text-base-content">The delivery is here: put it into stock now</span>
          </label>
          {receiveNow ? (
            <Field label="Into" error={e.locationId?.message} className="mt-3 max-w-sm">
              <select className="select w-full" {...register('locationId')}>
                {locations.data
                  ?.filter((l) => l.isActive)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </Field>
          ) : (
            <p className="text-muted mt-2 text-sm">It will wait under Registers as “Waiting to receive” until the goods arrive.</p>
          )}
        </Panel>
      )}

      {can('payments.record') && (
        <Panel title="Payment">
          <label className="label cursor-pointer gap-3">
            <input type="checkbox" className="toggle toggle-sm" {...register('payNow')} />
            <span className="text-base-content">Paid (or part paid) now</span>
          </label>
          {payNow && (
            <div className="mt-4">
              <PaymentFields form={form as never} prefix="payment" />
            </div>
          )}
        </Panel>
      )}

      <div className="border-base-300 bg-base-100/90 sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-lg backdrop-blur lg:bottom-4">
        <div>
          <p className="text-muted text-xs">Total</p>
          <p className="font-display text-2xl font-semibold tabular-nums">{formatGHS(fromPesewas(total))}</p>
        </div>
        <button type="submit" className="btn btn-neutral" disabled={save.isPending}>
          {save.isPending ? <span className="loading loading-spinner loading-xs" /> : <PackagePlus className="size-4" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export function ReceiveStockPage() {
  const { can } = useCan();
  const registers = (['medication', 'general', 'service'] as const).filter((r) => (r === 'service' ? can('services.record') : can('invoices.receive')));
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={
          <Link to="/app/registers" className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
            <ArrowLeft className="size-4" /> Registers
          </Link>
        }
        title="Receive stock"
        sub="Enter the invoice as it arrived. Medication lines become batches on the shelf, used first-expiry-first-out."
      />
      {registers.length ? <ReceiveForm registers={registers} /> : <EmptyState icon={ShieldX} title="Not available for your role" text="Ask an administrator if you need to record invoices." />}
    </div>
  );
}
