/**
 * One payment over the blurred page it was opened from: its details, editing, and a way
 * into the whole entry. The entry is loaded too, for its balance and to check the edit.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatGHS, PaymentCorrection, type InvoiceDetail, type PaymentListItem } from '@vednan/shared';
import { ArrowRight, CheckCircle2, PencilLine } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { api, isApiError } from '../../lib/api.ts';
import { formatDate, formatDateTime, METHOD_LABEL, REGISTER_LABEL } from '../../lib/format.ts';
import { refreshMoney } from '../../lib/refresh.ts';
import { useCan } from '../../lib/session.tsx';
import { applyServerErrors } from '../ui/form.tsx';
import { TableSkeleton } from '../ui/list.tsx';
import { PopUp } from '../ui/PopUp.tsx';
import { PaymentStatusBadge } from '../ui/StatusBadge.tsx';
import { PaymentActions } from './PaymentActions.tsx';
import { paymentDraft, PaymentFields, paymentRequest, type PaymentDraft } from './PaymentFields.tsx';

type Values = { payment: PaymentDraft };

function resolverFor({ id, updatedAt }: PaymentListItem, canClear: boolean): Resolver<Values, unknown, PaymentCorrection> {
  const base = zodResolver(z.preprocess((v) => ({ id, openedAs: updatedAt, ...paymentRequest((v as Values).payment, canClear) }), PaymentCorrection) as never) as unknown as Resolver<Values, unknown, PaymentCorrection>;
  return async (values, ctx, opts) => {
    const r = await base(values, ctx, opts);
    return Object.keys(r.errors).length ? { values: {}, errors: { payment: r.errors } as never } : r;
  };
}

function EditPayment({ p: latest, formId, onBusy, onSaved, unsaved }: { p: PaymentListItem; formId: string; onBusy: (busy: boolean) => void; onSaved: () => void; unsaved: RefObject<(() => boolean) | null> }) {
  const qc = useQueryClient();
  const { can } = useCan();
  // As it was opened, even if it is loaded again: what is typed belongs to that version.
  const [p] = useState(latest);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, PaymentCorrection>({ resolver: resolverFor(p, can('cheques.clear')), defaultValues: { payment: paymentDraft(p) } });
  const { isDirty } = form.formState;
  useEffect(() => {
    unsaved.current = () => isDirty;
    return () => {
      unsaved.current = null;
    };
  }, [unsaved, isDirty]);
  const save = useMutation({
    mutationFn: (payment: PaymentCorrection) => api('updateInvoice', { params: { id: p.invoiceId }, body: { register: p.register, payments: [payment] } }),
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
    onSuccess: () => {
      refreshMoney(qc);
      onSaved();
    },
    onError: (err) => {
      if (isApiError(err, 'CONFLICT')) void qc.invalidateQueries({ queryKey: ['invoice', p.invoiceId] });
      setFormError(applyServerErrors(err, (name, e) => form.setError(`payment.${String(name).replace(/^payments\.0\./, '')}` as never, e)));
    },
  });
  return (
    <form id={formId} noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-4">
      {formError && (
        <div role="alert" className="alert alert-error alert-soft">
          {formError}
        </div>
      )}
      <PaymentFields form={form as never} prefix="payment" />
    </form>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted text-xs">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function View({ p, d }: { p: PaymentListItem; d: InvoiceDetail }) {
  const ref = p.momoRef ?? p.transferRef;
  return (
    <>
      <p className="font-display text-3xl font-semibold tabular-nums">{formatGHS(p.amount)}</p>
      <div className="mt-2">
        <PaymentStatusBadge status={p.status} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
        <Detail label="Method">{METHOD_LABEL[p.method]}</Detail>
        <Detail label="Paid on">{formatDate(p.paidOn)}</Detail>
        {p.bankName && <Detail label="Bank">{p.bankName}</Detail>}
        {p.chequeNo && (
          <Detail label="Cheque number">
            <span className="font-mono">{p.chequeNo}</span>
          </Detail>
        )}
        {p.chequeDate && p.chequeDate !== p.paidOn && <Detail label="Date on the cheque">{formatDate(p.chequeDate)}</Detail>}
        {p.method === 'cheque' && p.status !== 'voided' && p.status !== 'bounced' && <Detail label="Date cleared">{p.clearedOn ? formatDate(p.clearedOn) : 'Not yet'}</Detail>}
        {ref && (
          <Detail label={p.momoRef ? 'MoMo reference' : 'Transfer reference'}>
            <span className="font-mono">{ref}</span>
          </Detail>
        )}
        {p.voidReason && <Detail label={p.status === 'voided' ? 'Why it was deleted' : 'Why it bounced'}>{p.voidReason}</Detail>}
        {p.voidedAt && <Detail label="Deleted">{formatDateTime(p.voidedAt)}</Detail>}
      </dl>
      <div className="border-base-300 bg-base-200/60 mt-6 rounded-2xl border p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0">
            <span className="text-muted">Paid for: </span>
            {p.description}
            {d.lines.length > 1 && ` + ${d.lines.length - 1} more`}
          </p>
          <Link to={`/app/registers/${d.id}`} className="link link-hover inline-flex items-center gap-1 font-medium">
            Open in Registers <ArrowRight className="size-4" />
          </Link>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-4 tabular-nums">
          <Detail label="Total">{formatGHS(d.total)}</Detail>
          <Detail label="Paid">{formatGHS(d.amountPaid)}</Detail>
          <Detail label="Still to pay">{formatGHS(d.balance)}</Detail>
        </dl>
      </div>
    </>
  );
}

export function PaymentPopUp({ payment, onClose }: { /** The row that was opened, or null. */ payment: PaymentListItem | null; onClose: () => void }) {
  const { can, canRecord } = useCan();
  const formId = useId();
  const unsaved = useRef<(() => boolean) | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const id = payment?.id;
  useEffect(() => {
    setEditing(false);
    setSaved(false);
  }, [id]);
  const entry = useQuery({ queryKey: ['invoice', payment?.invoiceId], queryFn: () => api('getInvoice', { params: { id: payment!.invoiceId } }), enabled: Boolean(payment) });
  // Loaded before editing starts: a select drops a value it has no option for.
  const banks = useQuery({ queryKey: ['banks'], queryFn: () => api('listBanks'), enabled: Boolean(payment) });
  const d = entry.data;
  const p = d?.payments.find((x) => x.id === id);
  const holdsStock = d?.lines.some((l) => l.productId);
  const canEdit = p && (p.status === 'pending' || p.status === 'cleared') && can('payments.record') && canRecord(p.register) && (!holdsStock || can('invoices.receive'));

  return (
    <PopUp
      open={Boolean(payment)}
      onClose={onClose}
      compact
      title={editing ? 'Edit payment' : 'Payment details'}
      sub={payment ? [payment.supplierName ?? payment.description, REGISTER_LABEL[payment.register], payment.invoiceNo].filter(Boolean).join(' · ') : undefined}
      scrollKey={editing ? 'edit' : 'view'}
      discard={{ question: 'Discard your changes?', needed: () => unsaved.current?.() ?? false }}
      footer={
        p &&
        (editing ? (
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="submit" form={formId} className="btn btn-neutral" disabled={busy || !banks.data}>
              {busy && <span className="loading loading-spinner loading-xs" />}
              Save changes
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-3">
            {canEdit && (
              <button
                type="button"
                className="btn btn-neutral btn-sm order-last ml-auto"
                onClick={() => {
                  setSaved(false);
                  setEditing(true);
                }}
              >
                <PencilLine className="size-4" /> Edit
              </button>
            )}
            <PaymentActions payment={p} buttons onDeleted={onClose} />
          </div>
        ))
      }
    >
      <div className="p-4 sm:p-6">
        {saved && !editing && (
          <div role="status" className="alert alert-success alert-soft mb-5">
            <CheckCircle2 className="size-5" /> Changes saved.
          </div>
        )}
        {entry.isError || (editing && banks.isError) ? (
          <div className="alert alert-error alert-soft">{(entry.error ?? banks.error)?.message}</div>
        ) : !d || !p || (editing && !banks.data) ? (
          <TableSkeleton rows={3} />
        ) : editing ? (
          <EditPayment
            p={p}
            formId={formId}
            unsaved={unsaved}
            onBusy={setBusy}
            onSaved={() => {
              setEditing(false);
              setSaved(true);
            }}
          />
        ) : (
          <View p={p} d={d} />
        )}
      </div>
    </PopUp>
  );
}
