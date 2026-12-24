/**
 * Payment details used in the purchase forms, the edit form and the "Record payment" dialog.
 * Asks only for what the chosen method needs: cheques need a bank and number,
 * MoMo needs its reference, bank transfers need the bank.
 */
import { useQuery } from '@tanstack/react-query';
import { PAYMENT_METHODS, type PaymentMethod } from '@vednan/shared';
import { Banknote, Landmark, ReceiptText, Smartphone, type LucideIcon } from 'lucide-react';
import { get, useWatch, type FieldErrors, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { api } from '../../lib/api.ts';
import { METHOD_LABEL, todayIso } from '../../lib/format.ts';
import { useCan } from '../../lib/session.tsx';
import { Field } from '../ui/form.tsx';

export type PaymentDraft = {
  amount: string;
  method: PaymentMethod;
  paidOn: string;
  bankId: string;
  chequeNo: string;
  chequeDate: string;
  momoRef: string;
  transferRef: string;
  /** Cheques: when the bank cleared it, if it has. */
  clearedOn: string;
};

export function paymentDefaults(amount = ''): PaymentDraft {
  return { amount, method: 'cheque', paidOn: todayIso(), bankId: '', chequeNo: '', chequeDate: '', momoRef: '', transferRef: '', clearedOn: '' };
}

const nul = (s: string) => (s.trim() === '' ? null : s.trim());

/** Form boxes to the contract's payment: only what the method uses, and null for "nothing". */
export function paymentRequest(p: PaymentDraft, canClear: boolean) {
  const cheque = p.method === 'cheque';
  return {
    amount: p.amount.trim(),
    method: p.method,
    paidOn: p.paidOn,
    bankId: cheque || p.method === 'bank_transfer' ? nul(p.bankId) : null,
    chequeNo: cheque ? nul(p.chequeNo) : null,
    chequeDate: cheque ? nul(p.chequeDate) : null,
    momoRef: p.method === 'momo' ? nul(p.momoRef) : null,
    transferRef: p.method === 'bank_transfer' ? nul(p.transferRef) : null,
    ...(cheque && canClear ? { clearedOn: nul(p.clearedOn) } : {}),
  };
}

const ICON: Record<PaymentMethod, LucideIcon> = { cheque: ReceiptText, momo: Smartphone, cash: Banknote, bank_transfer: Landmark };

/** `prefix` is where the payment sits in the form: "payment", or "payments.0". */
export function PaymentFields({ form, prefix }: { form: UseFormReturn<FieldValues>; prefix: string }) {
  const { can } = useCan();
  const { register, control, formState, setValue } = form;
  const method = useWatch({ control, name: `${prefix}.method` }) as PaymentMethod;
  const bankId = useWatch({ control, name: `${prefix}.bankId` }) as string;
  const banks = useQuery({ queryKey: ['banks'], queryFn: () => api('listBanks') });
  const e = get(formState.errors, prefix) as FieldErrors<PaymentDraft> | undefined;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <span className="fieldset-legend pb-1 text-[13px] font-medium">How was it paid?</span>
        <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PAYMENT_METHODS.map((m) => {
            const Icon = ICON[m];
            const active = method === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setValue(`${prefix}.method`, m, { shouldValidate: formState.isSubmitted })}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors ${active ? 'border-neutral bg-neutral text-neutral-content' : 'border-base-300 bg-base-100 hover:border-base-content/30'}`}
              >
                <Icon className="size-4" strokeWidth={1.6} /> {METHOD_LABEL[m]}
              </button>
            );
          })}
        </div>
      </div>
      <Field label="Amount (GH₵)" error={e?.amount?.message}>
        <input className="input w-full tabular-nums" inputMode="decimal" {...register(`${prefix}.amount`)} placeholder="0.00" />
      </Field>
      <Field label="Paid on" error={e?.paidOn?.message}>
        <input className="input w-full" type="date" max={todayIso()} {...register(`${prefix}.paidOn`)} />
      </Field>
      {(method === 'cheque' || method === 'bank_transfer') && (
        <Field label="Bank" error={e?.bankId?.message}>
          <select className="select w-full" {...register(`${prefix}.bankId`)}>
            <option value="">Choose…</option>
            {banks.data
              ?.filter((b) => b.isActive || b.id === bankId)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </Field>
      )}
      {method === 'cheque' && (
        <>
          <Field label="Cheque number" error={e?.chequeNo?.message}>
            <input className="input w-full font-mono" inputMode="numeric" {...register(`${prefix}.chequeNo`)} />
          </Field>
          <Field label="Cheque date" hint="Only if post-dated" error={e?.chequeDate?.message}>
            <input className="input w-full" type="date" {...register(`${prefix}.chequeDate`)} />
          </Field>
          {can('cheques.clear') && (
            <Field label="Date cleared" hint="Leave empty while the cheque is pending" error={e?.clearedOn?.message}>
              <input className="input w-full" type="date" max={todayIso()} {...register(`${prefix}.clearedOn`)} />
            </Field>
          )}
        </>
      )}
      {method === 'momo' && (
        <Field label="MoMo reference" error={e?.momoRef?.message}>
          <input className="input w-full font-mono" {...register(`${prefix}.momoRef`)} placeholder="Transaction ID" />
        </Field>
      )}
      {method === 'bank_transfer' && (
        <Field label="Transfer reference" hint="Optional" error={e?.transferRef?.message}>
          <input className="input w-full font-mono" {...register(`${prefix}.transferRef`)} />
        </Field>
      )}
    </div>
  );
}
