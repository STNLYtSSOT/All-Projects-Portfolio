/**
 * A from and to date, over the blurred page. Type them, or pick the first and the last
 * day on the calendar; both show the same dates.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { formatDate, formatMonthYear, todayIso } from '../../lib/format.ts';
import { Field, Modal } from '../ui/form.tsx';

export type DateRange = { from: string; to: string };

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
/** While a year is being typed the box holds dates like 0002-05-01. */
const real = (d: string | undefined): d is string => /^2\d{3}-\d{2}-\d{2}$/.test(d ?? '');
const pad = (n: number) => String(n).padStart(2, '0');

function moveMonth(ym: string, by: number) {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

function Calendar({ month, onMonth, from, to, onPick }: { month: string; onMonth: (ym: string) => void; from: string; to: string; onPick: (d: string) => void }) {
  const [y, m] = [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
  const blanks = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const days = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${pad(i + 1)}`);
  const today = todayIso();
  return (
    <div className="border-base-300 mt-5 rounded-2xl border p-3 sm:p-4">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="btn btn-ghost btn-circle btn-sm" onClick={() => onMonth(moveMonth(month, -1))} aria-label="Previous month">
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-semibold" aria-live="polite">
          {formatMonthYear(month)}
        </p>
        <button type="button" className="btn btn-ghost btn-circle btn-sm" onClick={() => onMonth(moveMonth(month, 1))} aria-label="Next month">
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-sm">
        {DAYS.map((d) => (
          <span key={d} className="text-muted py-1 text-xs" aria-hidden>
            {d}
          </span>
        ))}
        {/* Always six rows, so the window keeps its height from month to month. */}
        {Array.from({ length: 42 }, (_, i) => {
          const d = days[i - blanks];
          if (!d) return <span key={i} className="h-9" />;
          const end = d === from || d === to;
          const between = real(from) && real(to) && d > from && d < to;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onPick(d)}
              aria-label={formatDate(d)}
              aria-pressed={end || between}
              className={`h-9 cursor-pointer tabular-nums transition-colors ${end ? 'bg-neutral text-neutral-content rounded-lg font-semibold' : between ? 'bg-base-200' : 'hover:bg-base-200 rounded-lg'} ${d === today && !end ? 'font-semibold underline underline-offset-4' : ''}`}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Body({ start, onClose, onApply }: { start: Partial<DateRange>; onClose: () => void; onApply: (r: DateRange) => void }) {
  const [from, setFrom] = useState(start.from ?? '');
  const [to, setTo] = useState(start.to ?? '');
  const [month, setMonth] = useState((real(start.to) ? start.to : todayIso()).slice(0, 7));
  const backwards = real(from) && real(to) && to < from;
  const ready = real(from) && real(to) && !backwards;

  // The first day picked starts a new range and the second one ends it, in either order.
  const pick = (d: string) => {
    if (!real(from) || to) {
      setFrom(d);
      setTo('');
    } else if (d < from) {
      setTo(from);
      setFrom(d);
    } else setTo(d);
  };
  const typed = (set: (v: string) => void) => (v: string) => {
    set(v);
    if (real(v)) setMonth(v.slice(0, 7));
  };
  // The calendar below replaces the browser's own.
  const box = 'input w-full [&::-webkit-calendar-picker-indicator]:hidden';

  return (
    <Modal
      open
      blur
      onClose={onClose}
      title="Choose dates"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="date-range" className="btn btn-neutral" disabled={!ready}>
            Show report
          </button>
        </>
      }
    >
      <form
        id="date-range"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onApply({ from, to });
        }}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="From">
            <input type="date" className={box} value={from} onChange={(e) => typed(setFrom)(e.target.value)} />
          </Field>
          <Field label="To" error={backwards ? 'This is before the From date.' : undefined}>
            <input type="date" className={box} value={to} aria-invalid={backwards} onChange={(e) => typed(setTo)(e.target.value)} />
          </Field>
        </div>
        <Calendar month={month} onMonth={setMonth} from={from} to={to} onPick={pick} />
        <p className="text-muted mt-3 text-xs">{real(from) && !to ? 'Now pick the last day.' : 'Type the dates, or pick the first and last day on the calendar.'}</p>
      </form>
    </Modal>
  );
}

/** Opens with the dates in use, and forgets anything not applied. */
export function DateRangeModal({ open, ...rest }: { open: boolean; start: Partial<DateRange>; onClose: () => void; onApply: (r: DateRange) => void }) {
  return open ? <Body {...rest} /> : null;
}
