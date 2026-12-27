/**
 * Correct a saved entry: its details, lines and payments, saved together. The audit
 * log keeps the old and new values. Changed quantities move stock by the difference,
 * and the server refuses to take back stock that has already been issued.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatGHS, fromPesewas, toPesewas, UpdateInvoiceRequest, type InvoiceDetail, type ProductListItem, type SupplierListItem } from '@vednan/shared';
import { ArrowLeft, Info, Plus, Save, ShieldX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { blankLine, InvoiceLine, lineAmount, lineFor, lineRequest, type LineDraft } from '../components/forms/InvoiceLine.tsx';
import { paymentDraft, PaymentFields, paymentRequest, type PaymentDraft } from '../components/forms/PaymentFields.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { applyServerErrors, Field } from '../components/ui/form.tsx';
import { PageHeader, Panel, TableSkeleton } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { todayIso } from '../lib/format.ts';
import { allProducts } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';
import { useSupplierPicker } from '../lib/suppliers.ts';

type PaymentEdit = PaymentDraft & { paymentId: string };
type Values = { supplierId: string; invoiceNo: string; invoiceDate: string; notes: string; lines: LineDraft[]; payments: PaymentEdit[] };

const nul = (s: string) => (s.trim() === '' ? null : s.trim());

function toValues(d: InvoiceDetail, lump: boolean): Values {
  const lines: LineDraft[] = d.lines.map((l) => ({
    productId: l.productId ?? '',
    description: l.description,
    qty: l.qty,
    unitCost: l.unitCost,
    lineTotal: null,
    batchNo: l.batchNo ?? '',
    expiryDate: l.expiryDate ?? '',
    saved: { qty: l.qty, unitCost: l.unitCost, lineTotal: l.lineTotal },
  }));
  return {
    supplierId: d.supplierId ?? '',
    invoiceNo: d.invoiceNo ?? '',
    invoiceDate: d.invoiceDate,
    notes: d.notes ?? '',
    lines: lump || !lines.length ? [{ ...blankLine, description: d.lines[0]?.description ?? 'Medication', unitCost: d.total }] : lines.map((l) => lineFor(d.register, l)),
    payments: d.payments
      .filter((p) => p.status === 'pending' || p.status === 'cleared')
      .map((p) => ({ paymentId: p.id, ...paymentDraft(p) })),
  };
}

/** Only payments that were touched are sent, so an old one with gaps does not block other fixes. */
const touched = (v: Values, start: Values) => v.payments.map((p, i) => ({ p, i })).filter(({ p, i }) => (Object.keys(start.payments[i]!) as (keyof PaymentEdit)[]).some((k) => p[k] !== start.payments[i]![k]));

function resolverFor(d: InvoiceDetail, lump: boolean, start: Values, canClear: boolean): Resolver<Values, unknown, UpdateInvoiceRequest> {
  const schema = z.preprocess((raw) => {
    const v = raw as Values;
    return {
      register: d.register,
      openedAs: d.updatedAt,
      ...(lump ? { lumpSum: true } : {}),
      ...(d.register === 'service' ? {} : { supplierId: nul(v.supplierId) }),
      invoiceNo: nul(v.invoiceNo),
      invoiceDate: v.invoiceDate,
      notes: nul(v.notes),
      lines: v.lines.map((l) => lineRequest(l, d.register)),
      payments: touched(v, start).map(({ p }) => ({ id: p.paymentId, openedAs: d.payments.find((x) => x.id === p.paymentId)?.updatedAt, ...paymentRequest(p, canClear) })),
    };
  }, UpdateInvoiceRequest);
  const base = zodResolver(schema as never) as unknown as Resolver<Values, unknown, UpdateInvoiceRequest>;
  return async (values, ctx, opts) => {
    const r = await base(values, ctx, opts);
    const errs = r.errors as Record<string, unknown>;
    if (Array.isArray(errs.payments)) {
      const sent = errs.payments as unknown[];
      const byForm: unknown[] = [];
      touched(values, start).forEach(({ i }, k) => (byForm[i] = sent[k]));
      errs.payments = byForm;
    }
    return r;
  };
}

function EditForm({ d: latest, suppliers, products }: { d: InvoiceDetail; suppliers: SupplierListItem[]; products: ProductListItem[] }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useCan();
  // The entry as it was opened, even if it is loaded again: what is typed belongs to that one.
  const [d] = useState(latest);
  const lump = d.register === 'medication' && !d.lines.some((l) => l.productId);
  const holdsStock = d.register === 'medication' && !lump && d.status === 'received';
  const [start] = useState(() => toValues(d, lump));
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, UpdateInvoiceRequest>({ resolver: resolverFor(d, lump, start, can('cheques.clear')), defaultValues: start });
  const { register, control, handleSubmit, setValue, setError, formState } = form;
  const lines = useFieldArray({ control, name: 'lines' });
  const payments = useFieldArray({ control, name: 'payments' });
  const watched = useWatch({ control, name: 'lines' });
  const total = watched.reduce((s, l) => s + (lineAmount(l) ?? 0), 0);

  // An entry paid in full by one payment stays paid in full, unless that amount is typed over.
  const follows = start.payments.length === 1 && toPesewas(start.payments[0]!.amount) === toPesewas(d.total) && can('payments.record');
  const typedOver = formState.dirtyFields.payments?.[0]?.amount;
  useEffect(() => {
    if (follows && !typedOver && total > 0) setValue('payments.0.amount', fromPesewas(total));
  }, [follows, typedOver, total, setValue]);

  const save = useMutation({
    mutationFn: (body: UpdateInvoiceRequest) => api('updateInvoice', { params: { id: d.id }, body }),
    onSuccess: () => {
      for (const k of ['invoice', 'invoices', 'products', 'product', 'alerts', 'dashboard', 'suppliers', 'supplier', 'payments', 'cheques']) void qc.invalidateQueries({ queryKey: [k] });
      navigate(`/app/registers/${d.id}`, { state: { edited: true }, replace: true });
    },
    onError: (err) => {
      // Someone else changed it: the page behind this one must not go on showing the old version.
      if (isApiError(err, 'CONFLICT')) void qc.invalidateQueries({ queryKey: ['invoice', d.id], refetchType: 'none' });
      setFormError(applyServerErrors(err, setError as never));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  const e = formState.errors;
  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4 sm:space-y-6">
      {formError && (
        <div role="alert" className="alert alert-error alert-soft">
          {formError}
        </div>
      )}
      {holdsStock && (
        <div className="text-muted flex items-start gap-2 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>This entry added stock. If you change a quantity, the stock moves by the difference. Stock that has already been issued cannot be taken back.</p>
        </div>
      )}

      <Panel title="Details">
        <div className={`grid grid-cols-2 gap-4 max-sm:gap-3 max-sm:[&>:last-child]:col-span-2 ${d.register === 'service' ? 'sm:[&>:last-child]:col-span-2' : ''}`}>
          <Field label={d.register === 'service' ? 'Date' : 'Purchase date'} error={e.invoiceDate?.message}>
            <input className="input w-full" type="date" max={todayIso()} {...register('invoiceDate')} />
          </Field>
          {d.register !== 'service' && (
            <Field label="Supplier" hint={d.register === 'general' ? 'Optional' : undefined} error={e.supplierId?.message} className="max-sm:-order-1 max-sm:col-span-2">
              <select className="select w-full" {...register('supplierId')}>
                <option value="">{d.register === 'general' ? 'No supplier' : 'Choose…'}</option>
                {/* The one already on the entry stays, even if it is on another list. */}
                {d.supplierId && !suppliers.some((s) => s.id === d.supplierId) && <option value={d.supplierId}>{d.supplierName}</option>}
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {lump && (
            <>
              <Field label="Total amount (GH₵)" error={e.lines?.[0]?.unitCost?.message}>
                <input className="input w-full tabular-nums" inputMode="decimal" {...register('lines.0.unitCost')} />
              </Field>
              <Field label="What was bought" error={e.lines?.[0]?.description?.message}>
                <input className="input w-full" {...register('lines.0.description')} />
              </Field>
            </>
          )}
          <Field label={d.register === 'service' ? 'Reference' : 'Invoice number'} hint="Optional" error={e.invoiceNo?.message}>
            <input className="input w-full font-mono" {...register('invoiceNo')} />
          </Field>
          <Field label="Notes" hint="Optional" error={e.notes?.message}>
            <input className="input w-full" {...register('notes')} />
          </Field>
        </div>
      </Panel>

      {!lump && (
        <section>
          <h3 className="mb-3 text-[15px] font-semibold">{d.register === 'service' ? 'What was paid for' : 'Items'}</h3>
          <ul className="space-y-3">
            {lines.fields.map((f, i) => (
              <InvoiceLine key={f.id} i={i} count={lines.fields.length} form={form as never} reg={d.register} products={products} remove={() => lines.remove(i)} />
            ))}
          </ul>
          <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => lines.append(lineFor(d.register))}>
            <Plus className="size-4" /> Add another line
          </button>
        </section>
      )}

      {can('payments.record') &&
        payments.fields.map((f, i) => (
          <Panel key={f.id} title={payments.fields.length > 1 ? `Payment ${i + 1}` : 'Payment'}>
            <PaymentFields form={form as never} prefix={`payments.${i}`} />
          </Panel>
        ))}

      <div className="border-base-300 bg-base-100/90 sticky bottom-20 z-10 flex items-center justify-between gap-2 rounded-2xl border py-2.5 pr-2.5 pl-4 shadow-lg sm:flex-wrap sm:gap-3 sm:p-4 backdrop-blur lg:bottom-4">
        <div>
          <p className="text-muted text-xs">Total{total !== toPesewas(d.total) && `, was ${formatGHS(d.total)}`}</p>
          <p className="font-display text-lg font-semibold whitespace-nowrap tabular-nums sm:text-2xl">{formatGHS(fromPesewas(total))}</p>
        </div>
        <div className="flex gap-2 shrink-0 max-sm:gap-0 max-sm:*:px-3 max-sm:[&_svg]:hidden">
          <Link to={`/app/registers/${d.id}`} className="btn btn-ghost">
            Cancel
          </Link>
          <button type="submit" className="btn btn-neutral" disabled={save.isPending}>
            {save.isPending ? <span className="loading loading-spinner loading-xs" /> : <Save className="size-4" />}
            Save changes
          </button>
        </div>
      </div>
    </form>
  );
}

function EditScreen({ id }: { id: string }) {
  const { can, canRecord } = useCan();
  // Always start from what is saved now, not an earlier copy.
  const inv = useQuery({ queryKey: ['invoice', id, 'edit'], queryFn: () => api('getInvoice', { params: { id } }), gcTime: 0, refetchOnWindowFocus: false });
  // The lists load first: a select drops a value it has no option for.
  const suppliers = useSupplierPicker(inv.data?.register);
  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => allProducts({ active: 'true' }) });
  const banks = useQuery({ queryKey: ['banks'], queryFn: () => api('listBanks') });
  const d = inv.data;
  const error = inv.error ?? suppliers.error ?? products.error ?? banks.error;
  const allowed = d && d.status !== 'voided' && canRecord(d.register) && (d.register !== 'medication' || can('invoices.receive') || !d.lines.some((l) => l.productId));
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={
          <Link to={`/app/registers/${id}`} className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
            <ArrowLeft className="size-4" /> Back to the entry
          </Link>
        }
        title="Edit entry"
        sub="Put a mistake right. The audit log keeps the entry as it was."
      />
      {error ? (
        <div className="alert alert-error alert-soft">{isApiError(error, 'NOT_FOUND') ? 'This entry does not exist.' : error.message}</div>
      ) : !d || (suppliers.isEnabled && !suppliers.data) || !products.data || !banks.data ? (
        <TableSkeleton rows={5} />
      ) : allowed ? (
        <EditForm d={d} suppliers={suppliers.data?.data ?? []} products={products.data.data} />
      ) : (
        <EmptyState icon={ShieldX} title="This entry cannot be edited" text={d.status === 'voided' ? 'It was deleted. Restore it first.' : 'Your role cannot change this entry.'} />
      )}
    </div>
  );
}

export function EditEntryPage() {
  const { id = '' } = useParams();
  return (
    <RequirePermission needs={['invoices.view']}>
      <EditScreen key={id} id={id} />
    </RequirePermission>
  );
}
