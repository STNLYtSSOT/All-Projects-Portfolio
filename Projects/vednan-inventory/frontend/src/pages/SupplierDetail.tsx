/** One supplier: contact details, totals and a statement with a running balance. */
import { useQuery } from '@tanstack/react-query';
import { formatGHS, toPesewas } from '@vednan/shared';
import { ArrowLeft, Mail, MapPin, Pencil, Phone, ReceiptText, User, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { SupplierFormModal } from '../components/forms/SupplierForm.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { PageHeader, Panel, Segmented, TableSkeleton } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { capitalise, formatDate, formatInt, SUPPLIER_KIND_LABEL } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

type Range = '90d' | 'year' | 'all';

function isoDaysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function rangeQuery(r: Range) {
  if (r === '90d') return { from: isoDaysAgo(90) };
  if (r === 'year') return { from: `${new Date().getFullYear()}-01-01` };
  return {};
}

function SupplierScreen({ id }: { id: string }) {
  const { can } = useCan();
  const [editing, setEditing] = useState(false);
  const [range, setRange] = useState<Range>('90d');
  const supplier = useQuery({ queryKey: ['supplier', id], queryFn: () => api('getSupplier', { params: { id } }) });
  const statement = useQuery({ queryKey: ['supplier', id, 'statement', range], queryFn: () => api('supplierStatement', { params: { id }, query: rangeQuery(range) }) });

  const back = (
    <Link to="/app/suppliers" className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
      <ArrowLeft className="size-4" /> Suppliers
    </Link>
  );
  if (supplier.isError)
    return (
      <div className="mx-auto max-w-6xl">
        {back}
        <div className="alert alert-error alert-soft mt-4">{isApiError(supplier.error, 'NOT_FOUND') ? 'This supplier does not exist.' : supplier.error.message}</div>
      </div>
    );
  const s = supplier.data;
  const owed = s ? toPesewas(s.balance) > 0 : false;

  return (
    <div className="mx-auto max-w-6xl">
      {!s ? (
        <div className="mb-6 space-y-2">
          {back}
          <div className="skeleton h-9 w-72" />
        </div>
      ) : (
        <PageHeader
          back={back}
          title={s.name}
          sub={`${SUPPLIER_KIND_LABEL[s.kind]} supplier${s.tin ? ` · TIN ${s.tin}` : ''}`}
          actions={
            can('suppliers.manage') && (
              <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
                <Pencil className="size-3.5" /> Edit
              </button>
            )
          }
        />
      )}

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <Panel title="Contact">
          {!s ? (
            <div className="skeleton h-32 rounded-xl" />
          ) : (
            <ul className="space-y-3 text-sm">
              {[
                { icon: User, value: s.contactPerson },
                { icon: Phone, value: s.phone, href: s.phone ? `tel:${s.phone}` : undefined },
                { icon: Mail, value: s.email, href: s.email ? `mailto:${s.email}` : undefined },
                { icon: MapPin, value: s.address },
              ].map(({ icon: Icon, value, href }, i) => (
                <li key={i} className="flex items-start gap-3">
                  <Icon className="text-muted mt-0.5 size-4 shrink-0" strokeWidth={1.6} />
                  {value ? (
                    href ? (
                      <a href={href} className="link link-hover break-all">
                        {value}
                      </a>
                    ) : (
                      <span>{value}</span>
                    )
                  ) : (
                    <span className="text-muted">Not recorded</span>
                  )}
                </li>
              ))}
              {s.notes && <li className="bg-base-200/70 rounded-xl p-3 text-sm">{s.notes}</li>}
            </ul>
          )}
        </Panel>

        <div className="grid grid-cols-2 gap-3 lg:col-span-2 lg:grid-cols-2">
          {!s ? (
            Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-28 rounded-2xl" />)
          ) : (
            <>
              <div className={`col-span-2 rounded-2xl border p-4 sm:p-5 ${owed ? 'border-warning/50 bg-warning/10' : 'border-base-300 bg-base-200/60'}`}>
                <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">Owed now</p>
                <p className="font-display mt-1 text-2xl sm:text-3xl font-semibold tabular-nums">{owed ? formatGHS(s.balance) : 'Nothing owed'}</p>
                <p className="text-muted mt-1 text-sm">Includes cheques written but not yet cleared.</p>
              </div>
              <div className="border-base-300 bg-base-200/60 rounded-2xl border p-3.5 sm:p-4">
                <p className="text-muted flex items-center gap-1.5 font-mono text-[10.5px] tracking-wider uppercase">
                  <ReceiptText className="size-3.5" /> Invoiced
                </p>
                <p className="font-display mt-1 text-lg font-semibold tabular-nums sm:text-xl">{formatGHS(s.totalInvoiced)}</p>
                <p className="text-muted text-xs">
                  {formatInt(s.invoiceCount)} invoices · last {formatDate(s.lastInvoiceDate)}
                </p>
              </div>
              <div className="border-base-300 bg-base-200/60 rounded-2xl border p-3.5 sm:p-4">
                <p className="text-muted flex items-center gap-1.5 font-mono text-[10.5px] tracking-wider uppercase">
                  <Wallet className="size-3.5" /> Paid
                </p>
                <p className="font-display mt-1 text-lg font-semibold tabular-nums sm:text-xl">{formatGHS(s.totalPaid)}</p>
              </div>
            </>
          )}
        </div>
      </div>

      <Panel
        title="Statement"
        action={
          <Segmented<Range>
            label="Period"
            value={range}
            onChange={(r) => setRange(r ?? 'all')}
            options={[
              { value: '90d', label: '90 days' },
              { value: 'year', label: 'This year' },
              { value: 'all', label: 'All time' },
            ]}
          />
        }
        className="mt-4 sm:mt-6"
        bodyClass="p-0"
      >
        {statement.isPending ? (
          <TableSkeleton rows={5} />
        ) : statement.isError ? (
          <div className="alert alert-error alert-soft m-4">{statement.error.message}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-sm phone-rows table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Details</th>
                  <th className="text-right">Invoiced</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {statement.data.from && (
                  <tr className="text-muted">
                    <td>{formatDate(statement.data.from)}</td>
                    <td colSpan={4} className="max-sm:-order-1 max-sm:col-span-2">Opening balance</td>
                    <td className="text-right max-sm:-order-1">{formatGHS(statement.data.openingBalance)}</td>
                  </tr>
                )}
                {statement.data.entries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="max-sm:col-span-3 text-muted py-6 text-center">
                      No invoices or payments in this period.
                    </td>
                  </tr>
                )}
                {statement.data.entries.map((e) => (
                  <tr key={`${e.kind}-${e.refId}`}>
                    <td className="max-sm:text-muted whitespace-nowrap max-sm:order-1 max-sm:text-xs">{formatDate(e.date)}</td>
                    <td className="max-sm:text-muted font-mono text-xs max-sm:order-1 max-sm:truncate">{e.reference}</td>
                    <td className="max-w-xs truncate max-sm:col-span-2 max-sm:font-medium">{capitalise(e.description)}</td>
                    <td className="text-right max-sm:font-medium">{toPesewas(e.debit) ? formatGHS(e.debit) : ''}</td>
                    <td className="text-success text-right max-sm:font-medium">{toPesewas(e.credit) ? formatGHS(e.credit) : ''}</td>
                    <td className="max-sm:text-muted text-right font-medium max-sm:order-1 max-sm:text-xs max-sm:font-normal">
                      <span className="sm:hidden">Balance </span>
                      {formatGHS(e.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} className="max-sm:col-span-2">Closing balance</td>
                  <td className="text-right tabular-nums">{formatGHS(statement.data.closingBalance)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Panel>

      {s && <SupplierFormModal open={editing} onClose={() => setEditing(false)} supplier={s} />}
    </div>
  );
}

export function SupplierDetailPage() {
  const { id = '' } = useParams();
  return (
    <RequirePermission needs={['suppliers.view']}>
      <SupplierScreen key={id} id={id} />
    </RequirePermission>
  );
}
