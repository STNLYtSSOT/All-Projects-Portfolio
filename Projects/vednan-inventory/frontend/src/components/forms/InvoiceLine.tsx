/** One item on an entry, used when receiving an invoice and when correcting one. */
import { formatGHS, fromPesewas, toPesewas, type ProductListItem, type Register } from '@vednan/shared';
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
  batchNo: string;
  expiryDate: string;
  /** As recorded: keeps the invoice's own line total until the quantity or cost changes. */
  saved?: { qty: number; unitCost: string; lineTotal: string };
};
export type LinesForm = { lines: LineDraft[] };

export const blankLine: LineDraft = { productId: '', description: '', qty: 1, unitCost: '', batchNo: '', expiryDate: '' };
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

/** The recorded total, while the line still has the quantity and cost it was saved with. */
export const savedTotal = (l: LineDraft) => (l.saved && l.saved.qty === l.qty && l.saved.unitCost === l.unitCost.trim() ? l.saved.lineTotal : undefined);

/** A line's total in pesewas, or null while it is incomplete. */
export function lineAmount(l: LineDraft): number | null {
  const kept = savedTotal(l);
  if (kept) return toPesewas(kept);
  return MONEY.test(l.unitCost?.trim() ?? '') && l.qty > 0 ? Math.round(toPesewas(l.unitCost.trim()) * l.qty) : null;
}

const nul = (s: string) => (s.trim() === '' ? null : s.trim());

export function lineRequest(l: LineDraft, reg: Register) {
  const kept = savedTotal(l);
  return {
    productId: reg === 'medication' ? nul(l.productId) : null,
    description: l.description,
    qty: Number.isFinite(l.qty) ? l.qty : 0,
    unitCost: l.unitCost.trim(),
    batchNo: reg === 'medication' ? nul(l.batchNo) : null,
    expiryDate: reg === 'medication' ? nul(l.expiryDate) : null,
    ...(kept ? { lineTotal: kept } : {}),
  };
}

function productText(p: ProductListItem) {
  return [p.name, p.strength].filter(Boolean).join(' ');
}

export function InvoiceLine({ i, form, reg, products, remove, canRemove }: { i: number; form: UseFormReturn<LinesForm>; reg: Register; products: ProductListItem[]; remove: () => void; canRemove: boolean }) {
  const { register, setValue, formState, control } = form;
  const line = useWatch({ control, name: `lines.${i}` });
  const e = formState.errors.lines?.[i];
  const product = products.find((p) => p.id === line?.productId);
  const cents = line ? lineAmount(line) : null;
  const total = cents === null ? null : fromPesewas(cents);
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
        {reg === 'medication' && (
          <Field label="Product" error={e?.productId?.message} className="sm:col-span-3">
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
        <Field label="Description" error={e?.description?.message} className={reg === 'medication' ? 'sm:col-span-3' : 'sm:col-span-6'}>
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
