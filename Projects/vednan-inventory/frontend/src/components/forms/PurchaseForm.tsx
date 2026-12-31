/**
 * Records what was bought, for every register: the Purchases tab, and the pop-up on
 * Registers. Medication either goes
 * into stock (each item with its batch and expiry, received now or when it arrives), or
 * is entered as an amount only, which leaves stock alone.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreateInvoiceRequest, formatGHS, fromPesewas, lineCosts, toPesewas, type CreateInvoiceParsed, type InvoiceDetail, type InvoiceListItem, type Register } from '@vednan/shared';
import { CheckCircle2, PackagePlus, Plus, Save } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFieldArray, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { blankLine, InvoiceLine, lineAmount, lineFor, lineRequest, type LineDraft } from './InvoiceLine.tsx';
import { modeDefaults, modeErrors, ModeOfPayment, modePayments, type ModeDraft } from './PaymentFields.tsx';
import { applyServerErrors, Field, Modal } from '../ui/form.tsx';
import { Panel, Segmented } from '../ui/list.tsx';
import { api } from '../../lib/api.ts';
import { formatDate, REGISTER_LABEL, todayIso } from '../../lib/format.ts';
import { allProducts } from '../../lib/lists.ts';
import { useCan } from '../../lib/session.tsx';
import { SUPPLIER_LIST_HINT, useSupplierPicker } from '../../lib/suppliers.ts';

type FormValues = ModeDraft & {
  register: Register;
  supplierId: string;
  invoiceNo: string;
  invoiceDate: string;
  notes: string;
  /** Medication without items: only `amount` is used, and `lines` wait in case they switch back. */
  amountOnly: boolean;
  amount: string;
  lines: LineDraft[];
  receiveNow: boolean;
  locationId: string;
};

const linesTotal = (lines: LineDraft[]) => lines.reduce((s, l) => s + (lineAmount(l) ?? 0), 0);

const isAmountOnly = (v: Pick<FormValues, 'register' | 'amountOnly'>) => v.register === 'medication' && v.amountOnly;
const amountLine = (amount: string): LineDraft => ({ ...blankLine, description: 'Medication', unitCost: amount });
/** The lines to save, whichever way it is entered. */
const linesOf = (v: FormValues) => (isAmountOnly(v) ? [amountLine(v.amount)] : v.lines);

const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** An entry already saved with the same supplier, date and total. Without a supplier, the first description must match. */
async function findSame(body: CreateInvoiceParsed): Promise<InvoiceListItem | null> {
  const total = body.lines.reduce((s, l) => s + toPesewas(lineCosts(l).lineTotal), 0);
  const first = body.lines[0]!.description;
  const same = body.supplierId ? { supplierId: body.supplierId } : { register: body.register };
  const { data } = await api('listInvoices', { query: { ...same, from: body.invoiceDate, to: body.invoiceDate, limit: 100 } });
  return data.find((i) => i.status !== 'voided' && toPesewas(i.total) === total && (body.supplierId || plain(i.summary.replace(/ \+ \d+ more$/, '')) === plain(first))) ?? null;
}

/** Form boxes hold '' for "nothing"; the contract wants null or a missing key. */
function toRequest(v: FormValues, canClear: boolean): unknown {
  const nul = (s: string) => (s.trim() === '' ? null : s.trim());
  const lump = isAmountOnly(v);
  const lines = linesOf(v);
  return {
    register: v.register,
    supplierId: v.register === 'service' ? null : nul(v.supplierId),
    invoiceNo: nul(v.invoiceNo),
    invoiceDate: v.invoiceDate,
    notes: nul(v.notes),
    lumpSum: lump,
    lines: lines.map((l) => lineRequest(l, v.register)),
    receiveIntoLocationId: v.register === 'medication' && !lump && v.receiveNow ? nul(v.locationId) : null,
    payments: modePayments(v, fromPesewas(linesTotal(lines)), v.invoiceDate, canClear),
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
    // A full payment's amount has no box, and an amount of nothing is a problem with the mode.
    const owed = linesTotal(linesOf(values));
    delete pay.amount;
    if (canPay && owed === 0 && !errs.lines && values.mode && values.mode !== 'unpaid') errs.mode = { type: 'custom', message: 'There is no amount to pay. Enter the cost, or choose Not paid yet' };
    if (canPay) {
      const { mode, ...boxes } = modeErrors(values, values.invoiceDate, owed);
      if (mode) errs.mode = { type: 'custom', message: mode };
      for (const [k, message] of Object.entries(boxes)) pay[k] = { type: 'custom', message };
    }
    if (Object.keys(pay).length) errs.payment = pay;
    if (isAmountOnly(values) && errs.lines) {
      errs.amount = (errs.lines as { unitCost?: unknown }[])[0]?.unitCost;
      delete errs.lines;
    }
    return Object.keys(errs).length ? { values: {}, errors: r.errors } : r;
  };
}

/** Whether anything worth keeping has been entered. Dates and switches alone are not. */
const hasContent = (v: FormValues) =>
  Boolean(v.supplierId || v.invoiceNo || v.notes || v.amount || v.mode || v.lines.length > 1) || v.lines.some((l) => l.productId || l.description || l.unitCost || l.lineTotal || l.batchNo || l.expiryDate || l.qty !== 1);

interface PurchaseFormProps {
  /** The types to choose from. With only one there is no choice to show. */
  registers: Register[];
  start?: { register?: string | null; supplierId?: string | null; amountOnly?: boolean };
  /** After a save that does not stay for another entry. */
  onSaved: (inv: InvoiceDetail) => void;
  /** Lets a pop-up ask before closing whether something would be lost. */
  unsaved?: RefObject<(() => boolean) | null>;
}

export function PurchaseForm({ registers, start, onSaved, unsaved }: PurchaseFormProps) {
  const qc = useQueryClient();
  const { can } = useCan();
  const startRegister = registers.find((r) => r === start?.register) ?? registers[0]!;
  const box = useRef<HTMLFormElement>(null);
  /** In a pop-up the form scrolls inside it, not with the page. */
  const toTop = () => (box.current?.closest('[data-scroll]') ?? window).scrollTo({ top: 0, behavior: 'smooth' });
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<FormValues, unknown, CreateInvoiceParsed>({
    resolver: resolverFor(can('cheques.clear'), can('payments.record')),
    defaultValues: { register: startRegister, supplierId: start?.supplierId ?? '', invoiceNo: '', invoiceDate: todayIso(), notes: '', amountOnly: !can('invoices.receive') || !!start?.amountOnly, amount: '', lines: [lineFor(startRegister)], receiveNow: true, locationId: '', ...modeDefaults() },
  });
  const { register, control, handleSubmit, setValue, setError, getValues, reset, formState } = form;
  useEffect(() => {
    if (!unsaved) return;
    unsaved.current = () => hasContent(getValues());
    return () => {
      unsaved.current = null;
    };
  }, [unsaved, getValues]);
  const lines = useFieldArray({ control, name: 'lines' });
  const reg = useWatch({ control, name: 'register' });
  const lump = isAmountOnly({ register: reg, amountOnly: useWatch({ control, name: 'amountOnly' }) });
  const receiveNow = useWatch({ control, name: 'receiveNow' });
  const watchedLines = useWatch({ control, name: 'lines' });

  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => allProducts({ active: 'true' }) });
  const suppliers = useSupplierPicker(reg);
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });

  useEffect(() => {
    const first = locations.data?.find((l) => l.isActive);
    if (first && !form.getValues('locationId')) setValue('locationId', first.id);
  }, [locations.data, form, setValue]);

  const amount = useWatch({ control, name: 'amount' });
  const total = linesTotal(lump ? [amountLine(amount)] : (watchedLines ?? []));

  const changeRegister = (r: Register) => {
    setValue('register', r);
    setValue('supplierId', '');
    // Each type is priced its own way, so what was typed is carried over to the boxes it shows.
    setValue('lines', getValues('lines').map((l) => lineFor(r, l)));
  };

  const [same, setSame] = useState<{ entry: InvoiceListItem; body: CreateInvoiceParsed; again: boolean } | null>(null);
  const [saved, setSaved] = useState<InvoiceDetail | null>(null);
  const save = useMutation({
    mutationFn: async ({ body, sure }: { body: CreateInvoiceParsed; /** Stay here with a blank form. */ again: boolean; sure?: boolean }) => {
      // Only a warning: if the check itself fails, the entry still saves.
      const entry = sure ? null : await findSame(body).catch(() => null);
      return entry ? { entry, body } : api('createInvoice', { body });
    },
    onSuccess: (inv, { again }) => {
      if ('entry' in inv) return setSame({ ...inv, again });
      for (const k of ['invoices', 'products', 'product', 'alerts', 'dashboard', 'suppliers', 'supplier', 'payments', 'cheques']) void qc.invalidateQueries({ queryKey: [k] });
      if (!again) return onSaved(inv);
      setSame(null);
      setFormError(null);
      setSaved(inv);
      // The next one is usually from the same day, and entered the same way.
      reset({ ...form.formState.defaultValues, register: inv.register, lines: [lineFor(inv.register)], supplierId: '', invoiceDate: inv.invoiceDate, amountOnly: getValues('amountOnly'), receiveNow: getValues('receiveNow'), locationId: getValues('locationId') } as FormValues);
      toTop();
    },
    onError: (err) => {
      setSame(null);
      setSaved(null);
      setFormError(applyServerErrors(err, (name, e) => setError((name in getValues('payment') ? `payment.${String(name)}` : name) as never, e)));
      toTop();
    },
  });

  const submit = (again: boolean) => handleSubmit((body) => save.mutate({ body, again }));

  const e = formState.errors;
  const notes = (
    <Field label="Notes" error={e.notes?.message}>
      <input className="input w-full" {...register('notes')} placeholder="Optional" />
    </Field>
  );
  const linesError = (e.lines as { message?: string; root?: { message?: string } } | undefined)?.root?.message ?? (e.lines as { message?: string } | undefined)?.message;
  const intoStock = reg === 'medication' && !lump;
  const submitLabel = intoStock ? (receiveNow ? 'Save and receive into stock' : 'Save as waiting to receive') : 'Save to register';

  return (
    <>
      <form ref={box} noValidate onSubmit={submit(false)} className="space-y-4 sm:space-y-6">
        {formError && <div className="alert alert-error alert-soft">{formError}</div>}
        {saved && (
          <div role="status" className="alert alert-success alert-soft">
            <CheckCircle2 className="size-5" />
            <span>
              Saved {saved.supplierName ?? saved.lines[0]?.description}, {formatGHS(saved.total)}.{' '}
              <Link to={`/app/registers/${saved.id}`} className="underline">
                Open it
              </Link>
            </span>
          </div>
        )}

        {(registers.length > 1 || reg === 'medication') && (
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
            {registers.length > 1 && (
              <div className="max-w-full min-w-0">
                <span className="fieldset-legend pt-0 pb-1.5 text-[13px] font-medium">Type</span>
                <Segmented<Register> label="Type" value={reg} onChange={(r) => r && r !== reg && changeRegister(r)} options={registers.map((r) => ({ value: r, label: REGISTER_LABEL[r] }))} />
              </div>
            )}
            {reg === 'medication' && can('invoices.receive') && (
              <div>
                <span className="fieldset-legend pt-0 pb-1.5 text-[13px] font-medium">Stock</span>
                <Segmented<'stock' | 'amount'>
                  label="Stock"
                  value={lump ? 'amount' : 'stock'}
                  onChange={(v) => setValue('amountOnly', v === 'amount', { shouldValidate: formState.isSubmitted })}
                  options={[
                    { value: 'stock', label: 'Add to stock' },
                    { value: 'amount', label: 'Amount only' },
                  ]}
                />
              </div>
            )}
            {lump && <p className="text-muted w-full text-sm">This won’t change your stock.</p>}
          </div>
        )}

        <Panel title="Invoice">
          <div className={`grid grid-cols-2 gap-4 max-sm:gap-3 ${reg === 'service' ? '[&>:last-child]:col-span-2' : 'max-sm:[&>:first-child]:col-span-2 max-sm:[&>:last-child]:col-span-2'}`}>
            {reg !== 'service' && (
              <Field label={reg === 'general' ? 'Supplier (optional)' : 'Supplier'} hint={SUPPLIER_LIST_HINT[reg]} error={e.supplierId?.message}>
                <select className="select w-full" {...register('supplierId')}>
                  <option value="">{reg === 'general' ? 'No supplier' : 'Choose…'}</option>
                  {suppliers.data?.data.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={reg === 'service' ? 'Reference (optional)' : 'Invoice number'} error={e.invoiceNo?.message}>
              <input className="input w-full font-mono" {...register('invoiceNo')} placeholder={reg === 'service' ? 'Voucher no.' : 'INV-1234'} />
            </Field>
            <Field label={reg === 'service' ? 'Date' : 'Purchase date'} error={e.invoiceDate?.message}>
              <input className="input w-full" type="date" max={todayIso()} {...register('invoiceDate')} />
            </Field>
            {lump ? (
              <Field label="Total amount (GH₵)" error={e.amount?.message}>
                <input className="input w-full tabular-nums" inputMode="decimal" {...register('amount')} placeholder="0.00" />
              </Field>
            ) : (
              notes
            )}
          </div>
          {lump && (
            <div className="mt-6 space-y-6">
              {can('payments.record') && <ModeOfPayment form={form as never} total={total} />}
              {notes}
            </div>
          )}
        </Panel>

        {!lump && (
          <Panel title={reg === 'service' ? 'What was paid for' : 'Items'} action={linesError && <span className="text-error text-sm">{linesError}</span>} bodyClass="">
            <ul>
              {lines.fields.map((f, i) => (
                <InvoiceLine key={f.id} flat i={i} count={lines.fields.length} form={form as never} reg={reg} products={products.data?.data ?? []} remove={() => lines.remove(i)} />
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 sm:px-5">
              <button type="button" className="btn btn-ghost btn-sm -ml-3" onClick={() => lines.append(lineFor(reg))}>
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
              <div className="border-base-300 border-t p-4 sm:p-5">
                <ModeOfPayment form={form as never} total={total} />
              </div>
            )}
          </Panel>
        )}

        {intoStock && (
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

        <div className="flex flex-wrap justify-end gap-2 max-sm:[&>.btn]:flex-1 max-sm:[&>.btn]:whitespace-nowrap">
          <button type="button" className="btn" disabled={save.isPending} onClick={() => void submit(true)()}>
            Save and add another
          </button>
          <button type="submit" className="btn btn-neutral" disabled={save.isPending}>
            {save.isPending ? <span className="loading loading-spinner loading-xs" /> : intoStock ? <PackagePlus className="size-4" /> : <Save className="size-4" />}
            {submitLabel}
          </button>
        </div>
      </form>

      {/* Outside the form, so its buttons cannot submit it. */}
      <Modal
        blur
        open={!!same}
        onClose={() => setSame(null)}
        title="Already saved?"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setSame(null)}>
              Go back
            </button>
            <button type="button" className="btn btn-neutral" disabled={save.isPending} onClick={() => same && save.mutate({ body: same.body, again: same.again, sure: true })}>
              {save.isPending && <span className="loading loading-spinner loading-xs" />}
              Save anyway
            </button>
          </>
        }
      >
        {same && (
          <>
            <p>This looks like one you’ve already saved. Save anyway?</p>
            <p className="bg-base-200 mt-4 rounded-xl px-4 py-3 text-sm">
              <span className="block font-medium">
                {same.entry.supplierName ?? same.entry.summary}, {formatGHS(same.entry.total)}
              </span>
              <span className="text-muted">
                {(same.entry.register !== 'service'
                  ? [formatDate(same.entry.invoiceDate), same.entry.invoiceNo ? `Invoice ${same.entry.invoiceNo}` : 'No invoice number', same.entry.supplierName && same.entry.summary]
                  : [formatDate(same.entry.invoiceDate), same.entry.invoiceNo ? `Reference ${same.entry.invoiceNo}` : 'No reference']
                )
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </p>
          </>
        )}
      </Modal>
    </>
  );
}
