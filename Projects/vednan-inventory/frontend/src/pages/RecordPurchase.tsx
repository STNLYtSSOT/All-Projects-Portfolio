/**
 * The quick way to record medication: who it was bought from, how much, and how it
 * was paid. No products, batches or expiry dates, so it adds nothing to stock.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreateInvoiceRequest, formatGHS, type CreateInvoiceParsed, type InvoiceDetail } from '@vednan/shared';
import { ArrowLeft, CheckCircle2, Info, Save } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { PaymentFields, paymentDefaults, paymentRequest, type PaymentDraft } from '../components/forms/PaymentFields.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { applyServerErrors, Field } from '../components/ui/form.tsx';
import { PageHeader, Panel } from '../components/ui/list.tsx';
import { api } from '../lib/api.ts';
import { todayIso } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

type Values = { invoiceDate: string; supplierId: string; amount: string; description: string; invoiceNo: string; notes: string; payNow: boolean; payment: PaymentDraft };

const blank = (invoiceDate = todayIso()): Values => ({ invoiceDate, supplierId: '', amount: '', description: '', invoiceNo: '', notes: '', payNow: true, payment: { ...paymentDefaults(), paidOn: invoiceDate } });
const nul = (s: string) => (s.trim() === '' ? null : s.trim());

function resolverFor(canClear: boolean): Resolver<Values, unknown, CreateInvoiceParsed> {
  const schema = z.preprocess((raw) => {
    const v = raw as Values;
    return {
      register: 'medication',
      lumpSum: true,
      supplierId: nul(v.supplierId),
      invoiceNo: nul(v.invoiceNo),
      invoiceDate: v.invoiceDate,
      notes: nul(v.notes),
      lines: [{ description: nul(v.description) ?? 'Medication', qty: 1, unitCost: v.amount.trim() }],
      payments: v.payNow ? [paymentRequest(v.payment, canClear)] : [],
    };
  }, CreateInvoiceRequest);
  const base = zodResolver(schema as never) as unknown as Resolver<Values, unknown, CreateInvoiceParsed>;
  return async (values, ctx, opts) => {
    const r = await base(values, ctx, opts);
    const errs = r.errors as Record<string, unknown>;
    const line = (errs.lines as { unitCost?: unknown; description?: unknown }[] | undefined)?.[0];
    if (line?.unitCost) errs.amount = line.unitCost;
    if (line?.description) errs.description = line.description;
    if (Array.isArray(errs.payments) && errs.payments[0]) errs.payment = errs.payments[0];
    else if (errs.payments && !Array.isArray(errs.payments)) errs.payment = { amount: errs.payments };
    return r;
  };
}

function PurchaseForm() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useCan();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<InvoiceDetail | null>(null);
  const form = useForm<Values, unknown, CreateInvoiceParsed>({ resolver: resolverFor(can('cheques.clear')), defaultValues: blank() });
  const { register, control, handleSubmit, setValue, setError, formState, reset } = form;
  const amount = useWatch({ control, name: 'amount' });
  const payNow = useWatch({ control, name: 'payNow' });
  const invoiceDate = useWatch({ control, name: 'invoiceDate' });
  const paidEdited = formState.dirtyFields.payment;

  // The payment starts as the full amount on the same day; typing in it takes over.
  useEffect(() => {
    if (!paidEdited?.amount) setValue('payment.amount', amount);
  }, [amount, paidEdited?.amount, setValue]);
  useEffect(() => {
    if (!paidEdited?.paidOn) setValue('payment.paidOn', invoiceDate);
  }, [invoiceDate, paidEdited?.paidOn, setValue]);

  const suppliers = useQuery({ queryKey: ['suppliers', 'picker'], queryFn: () => api('listSuppliers', { query: { limit: 100, active: 'true' } }) });
  const options = useMemo(() => {
    const all = suppliers.data?.data ?? [];
    return [...all.filter((s) => s.kind === 'medical'), ...all.filter((s) => s.kind !== 'medical')];
  }, [suppliers.data]);

  const save = useMutation({
    mutationFn: ({ body }: { body: CreateInvoiceParsed; again: boolean }) => api('createInvoice', { body }),
    onSuccess: (inv, { again }) => {
      for (const k of ['invoices', 'dashboard', 'suppliers', 'supplier', 'payments', 'cheques']) void qc.invalidateQueries({ queryKey: [k] });
      if (!again) return navigate(`/app/registers/${inv.id}`, { state: { created: true } });
      setFormError(null);
      setSaved(inv);
      // The next receipt is usually from the same day.
      reset(blank(inv.invoiceDate));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onError: (err) => {
      setSaved(null);
      setFormError(applyServerErrors(err, setError as never));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });
  const submit = (again: boolean) => handleSubmit((body) => save.mutate({ body, again }));
  const e = formState.errors;

  return (
    <form noValidate onSubmit={submit(false)} className="space-y-6">
      {formError && <div className="alert alert-error alert-soft">{formError}</div>}
      {saved && (
        <div role="status" className="alert alert-success alert-soft">
          <CheckCircle2 className="size-5" />
          <span>
            Saved {saved.supplierName}, {formatGHS(saved.total)}.{' '}
            <Link to={`/app/registers/${saved.id}`} className="underline">
              Open it
            </Link>
          </span>
        </div>
      )}

      <Panel title="Purchase">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" error={e.invoiceDate?.message}>
            <input className="input w-full" type="date" max={todayIso()} {...register('invoiceDate')} />
          </Field>
          <Field label="Supplier" error={e.supplierId?.message}>
            <select className="select w-full" {...register('supplierId')}>
              <option value="">Choose…</option>
              {options.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Total amount (GH₵)" error={e.amount?.message}>
            <input className="input w-full tabular-nums" inputMode="decimal" {...register('amount')} placeholder="0.00" />
          </Field>
          <Field label="What was bought" hint="Optional" error={e.description?.message}>
            <input className="input w-full" {...register('description')} placeholder="Medication" />
          </Field>
          <Field label="Invoice number" hint="Optional" error={e.invoiceNo?.message}>
            <input className="input w-full font-mono" {...register('invoiceNo')} />
          </Field>
          <Field label="Notes" hint="Optional" error={e.notes?.message}>
            <input className="input w-full" {...register('notes')} />
          </Field>
        </div>
      </Panel>

      <Panel title="Payment">
        <label className="label cursor-pointer gap-3">
          <input type="checkbox" className="toggle toggle-sm" {...register('payNow')} />
          <span className="text-base-content">Paid (or part paid) now</span>
        </label>
        {payNow ? (
          <div className="mt-4">
            <PaymentFields form={form as never} prefix="payment" />
          </div>
        ) : (
          <p className="text-muted mt-2 text-sm">It will show as unpaid until a payment is recorded.</p>
        )}
      </Panel>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" disabled={save.isPending} onClick={() => void submit(true)()}>
          Save and add another
        </button>
        <button type="submit" className="btn btn-neutral" disabled={save.isPending}>
          {save.isPending ? <span className="loading loading-spinner loading-xs" /> : <Save className="size-4" />}
          Save purchase
        </button>
      </div>
    </form>
  );
}

export function RecordPurchasePage() {
  const { can } = useCan();
  return (
    <RequirePermission needs={['invoices.receive', 'purchases.record']}>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          back={
            <Link to="/app/registers" className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
              <ArrowLeft className="size-4" /> Registers
            </Link>
          }
          title="Record purchase"
          sub="Medication bought, as one amount with its payment."
        />
        <div className="text-muted mb-6 flex items-start gap-2 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            This goes into the register only and does not add stock.
            {can('invoices.receive') && (
              <>
                {' '}
                To put medicines on the shelf, use{' '}
                <Link to="/app/receive" className="text-base-content underline">
                  Receive stock
                </Link>
                .
              </>
            )}
          </p>
        </div>
        <PurchaseForm />
      </div>
    </RequirePermission>
  );
}
