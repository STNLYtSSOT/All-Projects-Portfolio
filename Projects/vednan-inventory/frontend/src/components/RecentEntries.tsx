/** The dashboard's latest entries from one register, deleted ones left out. */
import { formatGHS, SERVICE_DESCRIPTION_LABEL, type InvoiceListItem, type Register } from '@vednan/shared';
import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { formatDate, METHOD_LABEL } from '../lib/format.ts';
import { Panel } from './ui/list.tsx';

type Payment = InvoiceListItem['payments'][number];

const pending = <span className="text-warning-content bg-warning/20 rounded px-1.5 py-0.5 text-xs font-medium">Pending</span>;
const dash = <span className="text-muted">—</span>;

/** One line per payment, so an entry paid in parts reads across the row. */
function PerPayment({ i, pick }: { i: InvoiceListItem; pick: (p: Payment) => React.ReactNode }) {
  if (!i.payments.length) return dash;
  return i.payments.map((p) => (
    <span key={p.id} className="block whitespace-nowrap">
      {pick(p) || dash}
    </span>
  ));
}

const cleared = (p: Payment) => (p.method !== 'cheque' ? null : p.clearedOn ? formatDate(p.clearedOn) : pending);

/** Payment, bank, cheque number and clearance in one cell, for narrow panels and phones. */
function PaymentSummary({ i }: { i: InvoiceListItem }) {
  if (!i.payments.length) return <span className="text-muted">Not paid yet</span>;
  return i.payments.map((p) => (
    <span key={p.id} className="block">
      {[METHOD_LABEL[p.method], p.bankName, p.chequeNo].filter(Boolean).join(' · ')} {p.method === 'cheque' && !p.clearedOn && pending}
    </span>
  ));
}

function CompactList({ rows, className = '' }: { rows: InvoiceListItem[]; className?: string }) {
  return (
    <ul className={`divide-base-300 divide-y ${className}`}>
      {rows.map((i) => (
        <li key={i.id}>
          <Link to={`/app/registers/${i.id}`} className="hover:bg-base-200/60 flex items-start justify-between gap-4 px-4 py-3 text-sm sm:px-5">
            <div className="min-w-0">
              <p className="truncate font-medium">{i.supplierName ?? i.summary}</p>
              <p className="text-muted truncate text-xs">
                {formatDate(i.invoiceDate)}
                {i.supplierName && i.summary ? ` · ${i.summary}` : ''}
              </p>
              <div className="mt-1 text-xs">
                <PaymentSummary i={i} />
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-semibold tabular-nums">{formatGHS(i.total)}</p>
              <p className="text-muted text-xs">{i.enteredByName ?? '—'}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Every payment column on its own, as in the register. */
function WideTable({ rows }: { rows: InvoiceListItem[] }) {
  const navigate = useNavigate();
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="table-sm table">
        <thead>
          <tr>
            <th>Date</th>
            <th>{rows[0]?.register === 'service' ? SERVICE_DESCRIPTION_LABEL : 'Supplier'}</th>
            <th className="text-right">Amount</th>
            <th>Payment</th>
            <th>Bank</th>
            <th>Cheque no.</th>
            <th>Date cleared</th>
            <th>Entered by</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id} className="hover:bg-base-200/60 cursor-pointer" onClick={() => navigate(`/app/registers/${i.id}`)}>
              <td className="whitespace-nowrap tabular-nums">
                <Link to={`/app/registers/${i.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                  {formatDate(i.invoiceDate)}
                </Link>
              </td>
              <td className="max-w-52">
                <span className="block truncate font-medium">{i.supplierName ?? i.summary}</span>
                {i.register !== 'service' && <span className="text-muted block truncate text-xs">{i.supplierName ? i.summary : 'No supplier'}</span>}
              </td>
              <td className="text-right font-medium whitespace-nowrap tabular-nums">{formatGHS(i.total)}</td>
              <td>
                <PerPayment i={i} pick={(p) => METHOD_LABEL[p.method]} />
              </td>
              <td>
                <PerPayment i={i} pick={(p) => p.bankName} />
              </td>
              <td className="font-mono text-xs leading-5">
                <PerPayment i={i} pick={(p) => p.chequeNo} />
              </td>
              <td className="tabular-nums">
                <PerPayment i={i} pick={cleared} />
              </td>
              <td className="max-w-36 truncate">{i.enteredByName ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RecentEntries({ title, register, rows, wide = false, className = '' }: { title: string; register: Register; rows: InvoiceListItem[] | undefined; wide?: boolean; className?: string }) {
  return (
    <Panel
      title={title}
      className={`overflow-hidden ${className}`}
      bodyClass=""
      action={
        <Link to={register === 'medication' ? '/app/registers' : `/app/registers?register=${register}`} className="link link-hover inline-flex items-center gap-1 text-sm" aria-label={`All: ${title}`}>
          All <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      {!rows ? (
        <div className="skeleton m-5 h-48 rounded-xl" />
      ) : rows.length === 0 ? (
        <p className="text-muted px-5 py-6 text-sm">Nothing recorded yet.</p>
      ) : wide ? (
        <>
          <WideTable rows={rows} />
          <CompactList rows={rows} className="md:hidden" />
        </>
      ) : (
        <CompactList rows={rows} />
      )}
    </Panel>
  );
}
