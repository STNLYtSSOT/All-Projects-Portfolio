/** One item on an entry, used when receiving an invoice and when correcting one. */
import { formatGHS, fromPesewas, SERVICE_DESCRIPTION_LABEL, toPesewas, type ProductListItem, type Register } from '@vednan/shared';
import { Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { todayIso, unitLabel } from '../../lib/format.ts';
import { ease } from '../../lib/motion.ts';
import { Field } from '../ui/form.tsx';

export type LineDraft = {
  productId: string;
  description: string;
  qty: number;
  unitCost: string;
  /** Medication: the total as typed. Null where the line is priced by `unitCost`. */
  lineTotal: string | null;
  batchNo: string;
  expiryDate: string;
  /**
   * As recorded: keeps the invoice's own line total until the quantity or cost changes.
   * `sent` is what to send back when that differs from what the form shows (see `serviceLine`).
   */
  saved?: { qty: number; unitCost: string; lineTotal: string; sent?: { qty: number; unitCost: string } };
};

/** Services have no quantity or unit cost: the form holds the total as one unit. */
export function serviceLine(l: LineDraft): LineDraft {
  if (l.saved) {
    const { qty, unitCost, lineTotal } = l.saved;
    return { ...l, qty: 1, unitCost: lineTotal, saved: { qty: 1, unitCost: lineTotal, lineTotal, sent: { qty, unitCost } } };
  }
  const amount = lineAmount(l);
  return { ...l, qty: 1, lineTotal: null, unitCost: amount === null ? l.unitCost : fromPesewas(amount) };
}

/** Medication is entered by its total: the form never shows or sends a unit cost. */
export function medicationLine(l: LineDraft): LineDraft {
  const amount = lineAmount(l);
  return { ...l, unitCost: '', lineTotal: amount === null ? '' : fromPesewas(amount) };
}

/** General items are entered by unit cost. A total that does not divide exactly leaves it to be typed. */
function generalLine(l: LineDraft): LineDraft {
  const amount = lineAmount(l);
  return { ...l, lineTotal: null, unitCost: amount !== null && amount % l.qty === 0 ? fromPesewas(amount / l.qty) : l.unitCost };
}

/** A line the way its register is entered, keeping what was typed when the type changes. */
export const lineFor = (reg: Register, l: LineDraft = blankLine) => (reg === 'medication' ? medicationLine(l) : reg === 'service' ? serviceLine(l) : generalLine(l));

export type LinesForm = { lines: LineDraft[] };

export const blankLine: LineDraft = { productId: '', description: '', qty: 1, unitCost: '', lineTotal: null, batchNo: '', expiryDate: '' };
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

/** The recorded total, while the line still has the quantity and cost it was saved with. */
export const savedTotal = (l: LineDraft) => (l.saved && l.saved.qty === l.qty && l.saved.unitCost === l.unitCost.trim() ? l.saved.lineTotal : undefined);

/** A line's total in pesewas, or null while it is incomplete. */
export function lineAmount(l: LineDraft): number | null {
  if (l.lineTotal !== null) return MONEY.test(l.lineTotal.trim()) ? toPesewas(l.lineTotal.trim()) : null;
  const kept = savedTotal(l);
  if (kept) return toPesewas(kept);
  return MONEY.test(l.unitCost?.trim() ?? '') && l.qty > 0 ? Math.round(toPesewas(l.unitCost.trim()) * l.qty) : null;
}

const nul = (s: string) => (s.trim() === '' ? null : s.trim());

export function lineRequest(l: LineDraft, reg: Register) {
  const kept = savedTotal(l);
  const cost = l.lineTotal !== null ? { lineTotal: l.lineTotal.trim() } : { unitCost: l.unitCost.trim(), ...(kept ? { ...l.saved?.sent, lineTotal: kept } : {}) };
  return {
    productId: reg === 'medication' ? nul(l.productId) : null,
    description: l.description,
    qty: Number.isFinite(l.qty) ? l.qty : 0,
    ...cost,
    batchNo: reg === 'medication' ? nul(l.batchNo) : null,
    expiryDate: reg === 'medication' ? nul(l.expiryDate) : null,
  };
}

function productText(p: ProductListItem) {
  return [p.name, p.strength].filter(Boolean).join(' ');
}

/**
 * `count` is how many lines there are: the line numbers only show when there are several.
 * A removed line leaves at once. Fading it out kept its boxes alive, and they put a hidden
 * blank line back into the form, which then would not save.
 */
export function InvoiceLine({ i, count, form, reg, products, remove, flat }: { i: number; count: number; /** Inside a panel already, so no box of its own. */ flat?: boolean; form: UseFormReturn<LinesForm>; reg: Register; products: ProductListItem[]; remove: () => void }) {
  const { register, setValue, formState, control } = form;
  const line = useWatch({ control, name: `lines.${i}` });
  const e = formState.errors.lines?.[i];
  const product = products.find((p) => p.id === line?.productId);
  const cents = line ? lineAmount(line) : null;
  const total = cents === null ? null : fromPesewas(cents);
  const several = count > 1;
  const totalLabel = several ? `Line ${i + 1} total` : 'Total amount';
  const service = reg === 'service';
  const byTotal = reg === 'medication';
  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease }} className={flat ? 'border-base-300 px-5 py-4 not-last:border-b max-sm:px-4' : 'border-base-300 bg-base-100 rounded-2xl border p-4'}>
      {several && (
        <div className="mb-3 flex items-center justify-between">
          <span className="text-muted font-mono text-[11px] tracking-wider uppercase">Line {i + 1}</span>
          <button type="button" className="btn btn-ghost btn-xs text-muted" onClick={remove} aria-label={`Remove line ${i + 1}`}>
            <Trash2 className="size-3.5" /> Remove
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        {reg === 'medication' && (
          <Field label="Product" error={e?.productId?.message} className="col-span-2 sm:col-span-3">
            <select
              className="select w-full"
              {...register(`lines.${i}.productId`, {
                onChange: (ev: { target: { value: string } }) => {
                  const p = products.find((x) => x.id === ev.target.value);
                  if (p) setValue(`lines.${i}.description`, productText(p), { shouldValidate: formState.isSubmitted });
                },
              })}
            >
              <option value="">Choose…</option>
              {line?.productId && !product && <option value={line.productId}>{line.description}</option>}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {productText(p)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={service ? SERVICE_DESCRIPTION_LABEL : 'Description'} error={e?.description?.message} className={`col-span-2 ${reg === 'medication' ? 'sm:col-span-3' : service ? 'sm:col-span-4' : 'sm:col-span-6'}`}>
          <input className="input w-full" {...register(`lines.${i}.description`)} placeholder={service ? 'e.g. Night duty allowance, December' : 'As on the invoice'} />
        </Field>
        {service ? (
          <Field label={`${totalLabel} (GH₵)`} error={e?.unitCost?.message} className="col-span-2">
            <input className="input w-full tabular-nums" inputMode="decimal" {...register(`lines.${i}.unitCost`)} placeholder="0.00" />
          </Field>
        ) : (
          <>
            <Field label={product ? `Quantity (${unitLabel(product.unit)})` : 'Quantity'} error={e?.qty?.message} className={`max-sm:self-end ${byTotal ? 'sm:col-span-3' : 'sm:col-span-2'}`}>
              <input className="input w-full" type="number" min={1} inputMode="numeric" {...register(`lines.${i}.qty`, { valueAsNumber: true })} />
            </Field>
            {byTotal ? (
              <Field label={`${totalLabel} (GH₵)`} error={e?.lineTotal?.message} className="max-sm:self-end sm:col-span-3">
                <input className="input w-full tabular-nums" inputMode="decimal" {...register(`lines.${i}.lineTotal`)} placeholder="0.00" />
              </Field>
            ) : (
              <>
                <Field label="Unit cost (GH₵)" error={e?.unitCost?.message} className="max-sm:self-end sm:col-span-2">
                  <input className="input w-full" inputMode="decimal" {...register(`lines.${i}.unitCost`)} placeholder="0.00" />
                </Field>
                <div className="fieldset col-span-2 py-0">
                  <span className="fieldset-legend pb-1 text-[13px] font-medium">{totalLabel}</span>
                  <p className="bg-base-200 flex h-10 items-center rounded-[var(--radius-field)] px-3 text-sm font-medium tabular-nums">{total ? formatGHS(total) : '—'}</p>
                </div>
              </>
            )}
          </>
        )}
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
