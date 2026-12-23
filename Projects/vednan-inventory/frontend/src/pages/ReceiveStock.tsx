/**
 * New invoice for any register. For medication it also creates the batches
 * and puts the stock on the shelf in one step ("receive now"), or leaves a
 * draft to receive when the delivery arrives.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreateInvoiceRequest, formatGHS, fromPesewas, REGISTERS, type CreateInvoiceParsed, type Register } from '@vednan/shared';
import { ArrowLeft, PackagePlus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { blankLine, InvoiceLine, lineAmount, lineRequest, serviceLine, type LineDraft } from '../components/forms/InvoiceLine.tsx';
import { modeDefaults, modeErrors, ModeOfPayment, modePayments, type ModeDraft } from '../components/forms/PaymentFields.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { applyServerErrors, Field } from '../components/ui/form.tsx';
import { PageHeader, Panel, Segmented } from '../components/ui/list.tsx';
import { api } from '../lib/api.ts';
import { REGISTER_LABEL, todayIso } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';
import { ShieldX } from 'lucide-react';
import { SUPPLIER_LIST_HINT, useSupplierPicker } from '../lib/suppliers.ts';

type FormValues = ModeDraft & {
  register: Register;
  supplierId: string;
  invoiceNo: string;
  invoiceDate: string;
  notes: string;
  lines: LineDraft[];
  receiveNow: boolean;
  locationId: string;
};

const linesTotal = (lines: LineDraft[]) => lines.reduce((s, l) => s + (lineAmount(l) ?? 0), 0);

/** Form boxes hold '' for "nothing"; the contract wants null or a missing key. */
function toRequest(v: FormValues, canClear: boolean): unknown {
  const nul = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    register: v.register,
    supplierId: nul(v.supplierId),
    invoiceNo: nul(v.invoiceNo),
    invoiceDate: v.invoiceDate,
    notes: nul(v.notes),
    lines: v.lines.map((l) => lineRequest(l, v.register)),
    receiveIntoLocationId: v.register === 'medication' && v.receiveNow ? nul(v.locationId) : null,
    payments: modePayments(v, fromPesewas(linesTotal(v.lines)), v.invoiceDate, canClear),
  };
}

/** Validate with the shared contract, then map its error paths onto the form's names. */
function resolverFor(canClear: boolean, canPay: boolean): Resolver<FormValues, unknown, CreateInvoiceParsed> {
  const schema = z.preprocess((v) => toRequest(v as FormValues, canClear), CreateInvoiceRequest);
  const base = zodResolver(schema as never) as unknown as Resolver<FormValues, unknown, CreateInvoiceParsed>;
  return async (values, ctx, opts) => {
    const r = await base(values, ctx, opts);
    const errs = r.errors as Record<string, unknown>;
    if (errs.receiveIntoLocationId) errs.locationId = errs.receiveIntoLocationId;
    const pay: Record<string, unknown> = Array.isArray(errs.payments) ? { ...errs.payments[0] } : {};
    // The amount and date have no boxes here. Their own problems show on the lines and the invoice date.
    if (pay.amount && !errs.lines) errs.mode = { type: 'custom', message: 'There is no amount to pay. Enter the cost, or choose Not paid yet' };
    if (canPay) {
      const { mode, ...boxes } = modeErrors(values, values.invoiceDate);
      if (mode) errs.mode = { type: 'custom', message: mode };
      for (const [k, message] of Object.entries(boxes)) pay[k] = { type: 'custom', message };
    }
    if (Object.keys(pay).length) errs.payment = pay;
    return Object.keys(errs).length ? { values: {}, errors: r.errors } : r;
  };
}

function ReceiveForm({ registers }: { registers: Register[] }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useCan();
  const [sp] = useSearchParams();
  const startRegister = registers.find((r) => r === sp.get('register')) ?? registers[0]!;
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<FormValues, unknown, CreateInvoiceParsed>({
    resolver: resolverFor(can('cheques.clear'), can('payments.record')),
    defaultValues: { register: startRegister, supplierId: sp.get('supplier') ?? '', invoiceNo: '', invoiceDate: todayIso(), notes: '', lines: [blankLine], receiveNow: true, locationId: '', ...modeDefaults() },
  });
  const { register, control, handleSubmit, setValue, setError, getValues, formState } = form;
  const lines = useFieldArray({ control, name: 'lines' });
  const reg = useWatch({ control, name: 'register' });
  const receiveNow = useWatch({ control, name: 'receiveNow' });
  const watchedLines = useWatch({ control, name: 'lines' });

  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => api('listProducts', { query: { limit: 100, active: 'true' } }) });
  const suppliers = useSupplierPicker(reg);
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });

  useEffect(() => {
    const first = locations.data?.find((l) => l.isActive);
    if (first && !form.getValues('locationId')) setValue('locationId', first.id);
  }, [locations.data, form, setValue]);

  const total = linesTotal(watchedLines ?? []);

  const changeRegister = (r: Register) => {
    setValue('register', r);
    setValue('supplierId', '');
    // Services show only a total, so a hidden quantity must not multiply it.
    if (r === 'service') setValue('lines', getValues('lines').map(serviceLine));
  };

  const save = useMutation({
    mutationFn: (body: CreateInvoiceParsed) => api('createInvoice', { body }),
    onSuccess: (inv) => {
      for (const k of ['invoices', 'products', 'product', 'alerts', 'dashboard', 'suppliers', 'supplier', 'payments', 'cheques']) void qc.invalidateQueries({ queryKey: [k] });
      navigate(`/app/registers/${inv.id}`, { state: { created: true } });
    },
    onError: (err) => {
      setFormError(applyServerErrors(err, (name, e) => setError((name in getValues('payment') ? `payment.${String(name)}` : name) as never, e)));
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
            <div className="min-w-0 overflow-x-auto sm:col-span-2">
              <span className="fieldset-legend pb-1 text-[13px] font-medium">Register</span>
              <Segmented<Register> label="Register" value={reg} onChange={(r) => r && r !== reg && changeRegister(r)} options={registers.map((r) => ({ value: r, label: REGISTER_LABEL[r] }))} />
            </div>
          )}
          <Field label={reg === 'service' ? 'Paid to (optional)' : 'Supplier'} hint={SUPPLIER_LIST_HINT[reg]} error={e.supplierId?.message}>
            <select className="select w-full" {...register('supplierId')}>
              <option value="">{reg === 'service' ? 'Staff or other' : 'Choose…'}</option>
              {suppliers.data?.data.map((s) => (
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

      <Panel title={reg === 'service' ? 'What was paid for' : 'Items'} action={linesError && <span className="text-error text-sm">{linesError}</span>} bodyClass="">
        <ul>
          {lines.fields.map((f, i) => (
            <InvoiceLine key={f.id} flat i={i} count={lines.fields.length} form={form as never} reg={reg} products={products.data?.data ?? []} remove={() => lines.remove(i)} />
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-4">
          <button type="button" className="btn btn-ghost btn-sm -ml-3" onClick={() => lines.append(blankLine)}>
            <Plus className="size-4" /> Add another line
          </button>
          {/* A single line already shows it as its own total. */}
          {lines.fields.length > 1 && (
            <p className="flex items-baseline gap-3">
              <span className="text-[13px] font-medium">Total amount</span>
              <span className="font-display text-xl font-semibold tabular-nums">{formatGHS(fromPesewas(total))}</span>
            </p>
          )}
        </div>
        {can('payments.record') && (
          <div className="border-base-300 border-t p-5">
            <ModeOfPayment form={form as never} />
          </div>
        )}
      </Panel>

      {reg === 'medication' && (
        <Panel title="Receiving">
          <label className="label cursor-pointer gap-3">
            <input type="checkbox" className="toggle toggle-sm" {...register('receiveNow')} />
            <span className="text-base-content whitespace-normal">The delivery is here: put it into stock now</span>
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

      <div className="flex justify-end">
        <button type="submit" className="btn btn-neutral" disabled={save.isPending}>
          {save.isPending ? <span className="loading loading-spinner loading-xs" /> : <PackagePlus className="size-4" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export function ReceiveStockPage() {
  const { can, canRecord } = useCan();
  const [sp] = useSearchParams();
  // Without stock rights, medication goes through "Record purchase" as an amount.
  const registers = REGISTERS.filter((r) => canRecord(r) && (r !== 'medication' || can('invoices.receive')));
  const stock = registers.includes('medication') && (sp.get('register') ?? 'medication') === 'medication';
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={
          <Link to="/app/registers" className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
            <ArrowLeft className="size-4" /> Registers
          </Link>
        }
        title={stock ? 'Receive stock' : 'New entry'}
        sub={stock ? 'Enter the invoice as it arrived. Medication lines become batches on the shelf, used first-expiry-first-out.' : 'General items and services go into the registers. They add no stock.'}
      />
      {registers.length ? <ReceiveForm registers={registers} /> : <EmptyState icon={ShieldX} title="Not available for your role" text="Ask an administrator if you need to record invoices." />}
    </div>
  );
}
