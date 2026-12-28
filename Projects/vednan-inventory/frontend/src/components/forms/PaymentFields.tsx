/**
 * Payment details for every form that takes one. `PaymentFields` is the full set, with its own
 * amount and date; `ModeOfPayment` is the short one on Purchases, where the total and the
 * invoice date are used.
 * Asks only for what the chosen method needs: cheques need a bank and number,
 * bank transfers need the bank. A MoMo or transfer reference is optional.
 */
import { useQuery } from '@tanstack/react-query';
import { formatGHS, fromPesewas, PAYMENT_METHODS, toPesewas, type Payment, type PaymentMethod } from '@vednan/shared';
import { Banknote, Clock, Landmark, ReceiptText, Smartphone, type LucideIcon } from 'lucide-react';
import { get, useWatch, type FieldErrors, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { api } from '../../lib/api.ts';
import { METHOD_LABEL, todayIso } from '../../lib/format.ts';
import { useCan } from '../../lib/session.tsx';
import { Field } from '../ui/form.tsx';
import { Segmented } from '../ui/list.tsx';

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

/** A saved payment, as the form boxes hold it. */
export const paymentDraft = (p: Payment): PaymentDraft => ({
  amount: p.amount,
  method: p.method,
  paidOn: p.paidOn,
  bankId: p.bankId ?? '',
  chequeNo: p.chequeNo ?? '',
  chequeDate: p.chequeDate ?? '',
  momoRef: p.momoRef ?? '',
  transferRef: p.transferRef ?? '',
  clearedOn: p.method === 'cheque' ? (p.clearedOn ?? '') : '',
});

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

/** The row of payment choices. */
function ChoiceButtons<T extends string>({ label, value, options, onPick, className }: { label: string; value: string; options: { value: T; label: string; icon: LucideIcon }[]; onPick: (v: T) => void; className: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid grid-cols-2 gap-2 ${className}`}>
      {options.map(({ value: v, label: text, icon: Icon }) => {
        const active = value === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onPick(v)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors max-sm:last:odd:col-span-2 ${active ? 'border-neutral bg-neutral text-neutral-content' : 'border-base-300 bg-base-100 hover:border-base-content/30'}`}
          >
            <Icon className="size-4 shrink-0" strokeWidth={1.6} /> {text}
          </button>
        );
      })}
    </div>
  );
}

const METHOD_OPTIONS = PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m], icon: ICON[m] }));

type PartProps = { form: UseFormReturn<FieldValues>; prefix: string };
const paymentErrors = ({ form, prefix }: PartProps) => get(form.formState.errors, prefix) as FieldErrors<PaymentDraft> | undefined;

function BankField({ form, prefix }: PartProps) {
  const bankId = useWatch({ control: form.control, name: `${prefix}.bankId` }) as string;
  const banks = useQuery({ queryKey: ['banks'], queryFn: () => api('listBanks') });
  return (
    <Field label="Bank" error={paymentErrors({ form, prefix })?.bankId?.message}>
      <select className="select w-full" {...form.register(`${prefix}.bankId`)}>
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
  );
}

function ChequeNumberField({ form, prefix }: PartProps) {
  return (
    <Field label="Cheque number" error={paymentErrors({ form, prefix })?.chequeNo?.message}>
      <input className="input w-full font-mono" inputMode="numeric" {...form.register(`${prefix}.chequeNo`)} />
    </Field>
  );
}

function DateClearedField({ form, prefix }: PartProps) {
  const { can } = useCan();
  if (!can('cheques.clear')) return null;
  return (
    <Field label="Date cleared" hint="Leave empty while the cheque is pending" error={paymentErrors({ form, prefix })?.clearedOn?.message}>
      <input className="input w-full" type="date" max={todayIso()} {...form.register(`${prefix}.clearedOn`)} />
    </Field>
  );
}

/** What only MoMo or only a bank transfer asks for. */
function ReferenceField({ form, prefix, method }: PartProps & { method: string }) {
  const e = paymentErrors({ form, prefix });
  if (method === 'momo')
    return (
      <Field label="MoMo reference" hint="Optional" error={e?.momoRef?.message}>
        <input className="input w-full font-mono" {...form.register(`${prefix}.momoRef`)} placeholder="Transaction ID" />
      </Field>
    );
  if (method === 'bank_transfer')
    return (
      <Field label="Transfer reference" hint="Optional" error={e?.transferRef?.message}>
        <input className="input w-full font-mono" {...form.register(`${prefix}.transferRef`)} />
      </Field>
    );
  return null;
}

/** The full set, with its own amount and date. `prefix` is where the payment sits in the form: "payment", or "payments.0". */
export function PaymentFields({ form, prefix }: PartProps) {
  const { register, control, formState, setValue } = form;
  const method = useWatch({ control, name: `${prefix}.method` }) as PaymentMethod;
  const e = paymentErrors({ form, prefix });
  return (
    <div className="grid grid-cols-2 gap-4 max-sm:gap-3">
      <div className="col-span-2">
        <span className="fieldset-legend pb-1 text-[13px] font-medium">How was it paid?</span>
        <ChoiceButtons label="Payment method" value={method} options={METHOD_OPTIONS} onPick={(m) => setValue(`${prefix}.method`, m, { shouldValidate: formState.isSubmitted })} className="sm:grid-cols-4" />
      </div>
      <Field label="Amount (GH₵)" error={e?.amount?.message}>
        <input className="input w-full tabular-nums" inputMode="decimal" {...register(`${prefix}.amount`)} placeholder="0.00" />
      </Field>
      <Field label="Paid on" error={e?.paidOn?.message}>
        <input className="input w-full" type="date" max={todayIso()} {...register(`${prefix}.paidOn`)} />
      </Field>
      {(method === 'cheque' || method === 'bank_transfer') && <BankField form={form} prefix={prefix} />}
      {method === 'cheque' && (
        <>
          <ChequeNumberField form={form} prefix={prefix} />
          <Field label="Cheque date" hint="Only if post-dated" error={e?.chequeDate?.message}>
            <input className="input w-full" type="date" {...register(`${prefix}.chequeDate`)} />
          </Field>
          <DateClearedField form={form} prefix={prefix} />
        </>
      )}
      <ReferenceField form={form} prefix={prefix} method={method} />
    </div>
  );
}

/* ---------- Mode of Payment: the short version on the Purchases tab ---------- */

/** '' until someone chooses, so an unpaid invoice is never saved as paid by accident. */
export type PaymentMode = '' | PaymentMethod | 'unpaid';
/** The form fields this version uses. */
export type ModeDraft = { mode: PaymentMode; /** Only `payment.amount` of the total is paid now. */ partPaid: boolean; postDated: boolean; payment: PaymentDraft };

export const modeDefaults = (): ModeDraft => ({ mode: '', partPaid: false, postDated: false, payment: paymentDefaults() });

/** A typed amount in pesewas, or null while it is not one. */
const typedAmount = (s: string) => (/^\d{1,12}(\.\d{1,2})?$/.test(s.trim()) ? toPesewas(s.trim()) : null);

/** The payments to save: the whole total or the part typed, on the invoice date. None when it is not paid yet. */
export function modePayments(v: ModeDraft, total: string, invoiceDate: string, canClear: boolean) {
  if (v.mode === '' || v.mode === 'unpaid') return [];
  const draft: PaymentDraft = { ...v.payment, method: v.mode, amount: v.partPaid ? v.payment.amount : total, paidOn: invoiceDate, chequeDate: v.postDated ? v.payment.chequeDate : invoiceDate };
  return [paymentRequest(draft, canClear)];
}

/** What is wrong with a part payment, if anything. */
function partError(typed: string, total: number) {
  const paid = typedAmount(typed);
  if (!paid) return 'Enter the amount paid now';
  return total > 0 && paid >= total ? 'This is not less than the total. Choose Full payment if it is all paid' : undefined;
}

/** Checks the contract cannot make, because it never sees "nothing chosen", the switch or the tick box. `total` is in pesewas. */
export function modeErrors(v: ModeDraft, invoiceDate: string, total: number): { mode?: string; amount?: string; chequeDate?: string; clearedOn?: string } {
  if (v.mode === '') return { mode: 'Choose how it was paid, or Not paid yet' };
  if (v.mode === 'unpaid') return {};
  const short = v.partPaid ? partError(v.payment.amount, total) : undefined;
  const amount = short ? { amount: short } : {};
  if (v.mode !== 'cheque') return amount;
  return {
    ...amount,
    ...(v.postDated && !v.payment.chequeDate ? { chequeDate: 'Enter the date on the cheque' } : {}),
    ...(v.postDated && v.payment.chequeDate && v.payment.chequeDate <= invoiceDate ? { chequeDate: 'A post-dated cheque is dated after the invoice' } : {}),
    ...(v.payment.clearedOn > todayIso() ? { clearedOn: 'Cannot be in the future' } : {}),
  };
}

const MODE_OPTIONS = [...METHOD_OPTIONS, { value: 'unpaid' as const, label: 'Not paid yet', icon: Clock }];

/** `total` is the entry's, in pesewas. */
export function ModeOfPayment({ form, total }: { form: UseFormReturn<FieldValues>; total: number }) {
  const { register, control, formState, setValue } = form;
  const mode = useWatch({ control, name: 'mode' }) as PaymentMode;
  const postDated = useWatch({ control, name: 'postDated' }) as boolean;
  const partPaid = useWatch({ control, name: 'partPaid' }) as boolean;
  const paidNow = typedAmount((useWatch({ control, name: 'payment.amount' }) as string) ?? '');
  const left = paidNow && paidNow < total ? total - paidNow : null;
  const part = { form, prefix: 'payment' };
  const modeError = (formState.errors.mode as { message?: string } | undefined)?.message;
  return (
    <div>
      <h4 className="mb-3 text-[15px] font-semibold">Mode of Payment</h4>
      <ChoiceButtons label="Mode of Payment" value={mode} options={MODE_OPTIONS} onPick={(m) => setValue('mode', m, { shouldValidate: formState.isSubmitted })} className="sm:grid-cols-3 lg:grid-cols-5" />
      {modeError && (
        <p className="text-error mt-2 text-xs" role="alert">
          {modeError}
        </p>
      )}
      {mode === 'unpaid' && <p className="text-muted mt-3 text-sm">When it is paid, open the saved entry and use “Record payment”.</p>}
      {mode !== '' && mode !== 'unpaid' && (
        <div className="mt-4 space-y-3">
          <Segmented<'full' | 'part'>
            label="Full or part payment"
            value={partPaid ? 'part' : 'full'}
            onChange={(v) => setValue('partPaid', v === 'part')}
            options={[
              { value: 'full', label: 'Full payment' },
              { value: 'part', label: 'Part payment' },
            ]}
          />
          {partPaid && (
            <Field label="Amount paid now (GH₵)" hint={left === null ? undefined : `Still to pay: ${formatGHS(fromPesewas(left))}`} error={paymentErrors(part)?.amount?.message} className="max-w-xs">
              <input className="input w-full tabular-nums" inputMode="decimal" {...register('payment.amount')} placeholder="0.00" />
            </Field>
          )}
        </div>
      )}
      {(mode === 'cheque' || mode === 'momo' || mode === 'bank_transfer') && (
        <div className={`mt-4 grid grid-cols-2 gap-4 max-sm:gap-3 ${mode === 'cheque' ? 'sm:grid-cols-3' : ''}`}>
          {mode !== 'momo' && <BankField {...part} />}
          {mode === 'cheque' && (
            <>
              <ChequeNumberField {...part} />
              <DateClearedField {...part} />
              <label className="label cursor-pointer gap-2 self-center text-sm">
                <input type="checkbox" className="checkbox checkbox-sm" {...register('postDated')} />
                <span className="text-base-content">Post-dated cheque</span>
              </label>
              {postDated && (
                <Field label="Date on the cheque" error={paymentErrors(part)?.chequeDate?.message}>
                  <input className="input w-full" type="date" {...register('payment.chequeDate')} />
                </Field>
              )}
            </>
          )}
          <ReferenceField {...part} method={mode} />
        </div>
      )}
    </div>
  );
}
