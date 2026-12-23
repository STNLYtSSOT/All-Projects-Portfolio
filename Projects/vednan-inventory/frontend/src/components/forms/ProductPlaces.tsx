/** How much of a product is at each place, and the minimum each place should keep. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProductPlace, Unit } from '@vednan/shared';
import { ArrowLeftRight, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, isApiError } from '../../lib/api.ts';
import { formatInt, unitLabel } from '../../lib/format.ts';
import { useCan } from '../../lib/session.tsx';
import { Field, Modal } from '../ui/form.tsx';
import { Panel } from '../ui/list.tsx';
import { StockBadge } from '../ui/StatusBadge.tsx';

function MinimumDialog({ productId, place, onClose }: { productId: string; place: ProductPlace | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState('');
  useEffect(() => setValue(place?.minLevel == null ? '' : String(place.minLevel)), [place]);
  const save = useMutation({
    mutationFn: () => api('updateProductPlace', { params: { id: productId, locationId: place!.locationId }, body: { minLevel: value === '' ? null : Number(value) } }),
    onSuccess: (places) => {
      qc.setQueryData(['product', productId, 'places'], places);
      for (const k of ['alerts', 'products']) void qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
  });
  return (
    <Modal
      open={!!place}
      onClose={onClose}
      title={place ? `Minimum at ${place.locationName}` : ''}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-neutral" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <span className="loading loading-spinner loading-xs" />}
            Save
          </button>
        </>
      }
    >
      <p className="text-muted text-sm">You are warned when stock here falls to this number, in the app and in the daily email. Leave it empty for no minimum, or enter 0 to never be warned about this place.</p>
      {save.isError && <div className="alert alert-error alert-soft mt-3">{isApiError(save.error) ? save.error.message : 'Could not save. Please try again.'}</div>}
      <Field label="Warn at" className="mt-4 max-w-40">
        <input className="input w-full tabular-nums" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
      </Field>
    </Modal>
  );
}

export function ProductPlaces({ productId, unit }: { productId: string; unit: Unit }) {
  const { can } = useCan();
  const [editing, setEditing] = useState<ProductPlace | null>(null);
  const places = useQuery({ queryKey: ['product', productId, 'places'], queryFn: () => api('listProductPlaces', { params: { id: productId } }) });
  const total = (places.data ?? []).reduce((n, p) => n + p.onHand, 0);
  return (
    <Panel
      title="Where it is"
      className="mt-4 sm:mt-6"
      bodyClass="px-5 py-1"
      action={
        can('stock.move') &&
        total > 0 &&
        (places.data?.length ?? 0) > 1 && (
          <Link to={`/app/stock-flow?do=move&product=${productId}`} className="btn btn-sm">
            <ArrowLeftRight className="size-3.5" /> Move stock
          </Link>
        )
      }
    >
      {places.isPending ? (
        <div className="skeleton my-3 h-20 rounded-xl" />
      ) : places.isError ? (
        <div className="alert alert-error alert-soft my-3">{places.error.message}</div>
      ) : (
        <ul className="divide-base-300 divide-y">
          {places.data.map((p) => (
            <li key={p.locationId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="min-w-36 flex-1 font-medium max-sm:order-1">{p.locationName}</span>
              {(p.minLevel || p.onHand > 0) && (
                <span className="contents max-sm:order-3 max-sm:block">
                  <StockBadge status={p.status} />
                </span>
              )}
              <span className="min-w-24 text-right tabular-nums max-sm:order-2">
                {formatInt(p.onHand)} <span className="text-muted text-xs">{unitLabel(unit, p.onHand)}</span>
              </span>
              <span className="text-muted flex min-w-32 items-center justify-end gap-1 text-sm max-sm:order-4 max-sm:ml-auto">
                {p.minLevel === null ? 'No minimum' : p.minLevel === 0 ? 'No warnings' : `Minimum ${formatInt(p.minLevel)}`}
                {can('catalogue.manage') && (
                  <button type="button" className="btn btn-ghost btn-xs btn-square" onClick={() => setEditing(p)} aria-label={`Change the minimum at ${p.locationName}`}>
                    <Pencil className="size-3.5" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <MinimumDialog productId={productId} place={editing} onClose={() => setEditing(null)} />
    </Panel>
  );
}
