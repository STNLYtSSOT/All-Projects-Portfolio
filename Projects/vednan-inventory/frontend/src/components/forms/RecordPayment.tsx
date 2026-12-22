/** "Record payment" dialog for one invoice, checked against the shared contract. */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreatePaymentRequest, formatGHS, type CreatePaymentRequest as Parsed, type Invoice } from '@vednan/shared';
import { useEffect, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { z } from 'zod';
import { api } from '../../lib/api.ts';
import { useCan } from '../../lib/session.tsx';
import { applyServerErrors, Modal } from '../ui/form.tsx';
import { PaymentFields, paymentDefaults, paymentRequest, type PaymentDraft } from './PaymentFields.tsx';

type Values = { payment: PaymentDraft };

function resolverFor(invoiceId: string, canClear: boolean): Resolver<Values, unknown, Parsed> {
  const schema = z.preprocess((v) => ({ invoiceId, ...paymentRequest((v as Values).payment, canClear) }), CreatePaymentRequest);
  const base = zodResolver(schema as never) as unknown as Resolver<Values, unknown, Parsed>;
  return async (values, ctx, opts) => {
    const r = await base(values, ctx, opts);
    // The contract's errors are flat (amount, bankId…); the form nests them under "payment".
    const errs = r.errors as Record<string, unknown>;
    if (Object.keys(errs).length) r.errors = { payment: errs } as never;
    return r;
  };
}

export function RecordPaymentModal({ open, onClose, invoice }: { open: boolean; onClose: () => void; invoice: Invoice }) {
  const qc = useQueryClient();
  const { can } = useCan();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, Parsed>({ resolver: resolverFor(invoice.id, can('cheques.clear')), defaultValues: { payment: paymentDefaults(invoice.balance) } });

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    form.reset({ payment: paymentDefaults(invoice.balance) });
  }, [open, invoice.balance, form]);

  const save = useMutation({
    mutationFn: (body: Parsed) => api('createPayment', { body }),
    onSuccess: () => {
      for (const k of ['invoice', 'invoices', 'payments', 'cheques', 'dashboard', 'supplier', 'suppliers']) void qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
    onError: (err) => {
      const msg = applyServerErrors(err, (name, e) => form.setError(`payment.${String(name)}` as never, e));
      setFormError(msg);
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record a payment"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="payment-form" className="btn btn-neutral" disabled={save.isPending}>
            {save.isPending && <span className="loading loading-spinner loading-xs" />}
            Record payment
          </button>
        </>
      }
    >
      <form id="payment-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-4">
        <p className="text-muted text-sm">
          {invoice.supplierName ?? 'This entry'}
          {invoice.invoiceNo ? ` · ${invoice.invoiceNo}` : ''} · still to pay <span className="text-base-content font-semibold">{formatGHS(invoice.balance)}</span>
        </p>
        {formError && <div className="alert alert-error alert-soft">{formError}</div>}
        <PaymentFields form={form as never} prefix="payment" />
      </form>
    </Modal>
  );
}
