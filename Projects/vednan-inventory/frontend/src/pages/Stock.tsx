/**
 * Stock: three headline figures, what needs attention, and the first few
 * products. Every full list opens in a pop-up over the blurred page. What the
 * pop-up shows is kept in the URL, so it survives a refresh and the browser's
 * back button closes it.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { StockStatus } from '@vednan/shared';
import { AlertTriangle, Boxes, CalendarClock, Maximize2, PackageSearch, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ProductFormModal } from '../components/forms/ProductForm.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { ALERT_INFO, ALERT_LISTS, AlertRows, EXPIRY_LIST_DAYS, type AlertData, type AlertList } from '../components/stock/StockAlerts.tsx';
import { StockTable } from '../components/stock/StockTable.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { KpiTile, type Tile } from '../components/ui/KpiTile.tsx';
import { PageHeader, Pager, Panel, PhoneFilters, SearchField, Segmented, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { PopUp } from '../components/ui/PopUp.tsx';
import { api } from '../lib/api.ts';
import { formatInt, plural } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';
import { ProductView } from './ProductDetail.tsx';

const LIMIT = 25;
/** Rows shown on the page before "View all". */
const SHORT = 5;

type View = 'all' | AlertList;

/** A short list the size of a card. Clicking anywhere on it opens the full one. */
function ShortList({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return (
    // The "View all" button beside it does the same for the keyboard.
    <div className="cursor-pointer" onClick={onOpen}>
      {children}
    </div>
  );
}

function ViewAll({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-sm" onClick={onClick}>
      <Maximize2 className="size-3.5" /> {label}
    </button>
  );
}

/** Every product, with search, filters, sorting and pages. */
function useFullStock(open: boolean) {
  const { values, page, set } = useListParams(['q', 'status', 'category', 'place', 'sort'] as const);
  const status = (['ok', 'low', 'out'] as const).find((s) => s === values.status);
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api('listCategories'), enabled: open });
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations'), enabled: open });
  const places = (locations.data ?? []).filter((l) => l.isActive);
  const place = places.find((l) => l.id === values.place);
  const query = { page, limit: LIMIT, q: values.q, stockStatus: status, categoryId: values.category, locationId: values.place, sort: values.sort, active: 'true' as const };
  const list = useQuery({ queryKey: ['products', query], queryFn: () => api('listProducts', { query }), placeholderData: keepPreviousData, enabled: open });
  const rows = list.data?.data ?? [];
  const filtered = Boolean(values.q || status || values.category || values.place);

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3">
      <SearchField beside value={values.q} onChange={(q) => set({ q })} placeholder="Search name, strength or barcode" />
      <Segmented<StockStatus>
        label="Stock status"
        value={status}
        onChange={(s) => set({ status: s })}
        options={[
          { value: undefined, label: 'All' },
          { value: 'low', label: 'Running low' },
          { value: 'out', label: 'Out of stock' },
          { value: 'ok', label: 'In stock' },
        ]}
      />
      <PhoneFilters on={[values.place, values.category].filter(Boolean).length}>
        {places.length > 1 && (
          <select className="select select-sm bg-base-100 min-w-0 flex-1 max-sm:w-full lg:ml-auto lg:w-40 lg:flex-none" value={values.place ?? ''} onChange={(e) => set({ place: e.target.value || undefined })} aria-label="Place">
            <option value="">All places</option>
            {places.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        <select className={`select select-sm bg-base-100 min-w-0 flex-1 max-sm:w-full lg:w-40 lg:flex-none ${places.length > 1 ? '' : 'lg:ml-auto'}`} value={values.category ?? ''} onChange={(e) => set({ category: e.target.value || undefined })} aria-label="Category">
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </PhoneFilters>
    </div>
  );

  const body = (onOpen: (id: string) => void) =>
    list.isPending ? (
      <TableSkeleton />
    ) : list.isError ? (
      <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
    ) : rows.length === 0 ? (
      <div className="p-6">
        <EmptyState
          icon={PackageSearch}
          title={filtered ? 'Nothing matches' : 'No products yet'}
          text={filtered ? 'Try a different search or clear the filters.' : 'Add the first product to start tracking stock.'}
          action={
            filtered && (
              <button type="button" className="btn btn-sm" onClick={() => set({ q: undefined, status: undefined, category: undefined, place: undefined })}>
                Clear filters
              </button>
            )
          }
        />
      </div>
    ) : (
      <div className={list.isPlaceholderData ? 'opacity-60' : ''}>
        <StockTable rows={rows} onePlace={Boolean(place)} sorting={{ sort: values.sort ?? 'name', onSort: (sort) => set({ sort }) }} onOpen={onOpen} />
      </div>
    );

  return {
    toolbar,
    body,
    footer: list.data && list.data.total > 0 ? <Pager page={page} limit={LIMIT} total={list.data.total} onPage={(p) => set({ page: String(p) })} /> : undefined,
    sub: place ? `What is at ${place.name} now. Running low here follows the minimum set for this place.` : 'Click a product to see its batches and history.',
    scrollKey: JSON.stringify(query),
  };
}

function StockScreen() {
  const { can } = useCan();
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<AlertList>('low');
  const [sp, setSp] = useSearchParams();
  const attention = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLDivElement>(null);

  const asked = sp.get('view');
  // Links with only a search or filter, such as the search at the top, open the full table.
  const view: View | undefined = ALERT_LISTS.find((l) => l === asked) ?? (asked === 'all' || ['q', 'status', 'category', 'place', 'product'].some((k) => sp.get(k)) ? 'all' : undefined);
  const productId = sp.get('product');
  const [lastView, setLastView] = useState<View>('all');
  if (view && view !== lastView) setLastView(view);
  // While it fades out, the pop-up keeps showing what it had.
  const shown = view ?? lastView;

  // Name the view in the URL, or clearing the search would close the pop-up.
  useEffect(() => {
    if (!view || asked === view) return;
    setSp(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('view', view);
        return next;
      },
      { replace: true },
    );
  }, [view, asked, setSp]);

  const open = (v: View) => setSp({ view: v });
  const close = () => setSp({}, { replace: true });
  const openProduct = (id: string) =>
    setSp((prev) => {
      const next = new URLSearchParams(prev);
      if (!next.get('view')) next.set('view', 'all');
      next.set('product', id);
      return next;
    });
  const backToList = () =>
    setSp(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('product');
        return next;
      },
      { replace: true },
    );

  const summary = useQuery({ queryKey: ['dashboard'], queryFn: () => api('dashboardSummary') });
  const low = useQuery({ queryKey: ['alerts', 'low-stock'], queryFn: () => api('lowStockAlerts') });
  const expiring = useQuery({ queryKey: ['alerts', 'expiring', EXPIRY_LIST_DAYS], queryFn: () => api('expiringAlerts', { query: { days: EXPIRY_LIST_DAYS } }) });
  const topup = useQuery({ queryKey: ['alerts', 'places'], queryFn: () => api('placeStockAlerts') });
  const firstFew = { page: 1, limit: SHORT, active: 'true' as const };
  const first = useQuery({ queryKey: ['products', firstFew], queryFn: () => api('listProducts', { query: firstFew }) });
  const data: AlertData = { low: low.data, expiring: expiring.data, topup: topup.data };
  const failed = [summary, low, expiring, topup, first].find((q) => q.isError)?.error;
  const full = useFullStock(shown === 'all');

  const k = summary.data?.kpis;
  const out = low.data?.filter((a) => a.onHand <= 0).length ?? 0;
  const within30 = expiring.data?.filter((e) => e.expiryStatus === 'within_30').length ?? 0;
  const expired = expiring.data?.filter((e) => e.expiryStatus === 'expired').length ?? 0;
  const show = (l: AlertList) => {
    setTab(l);
    attention.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const tiles: (Tile | null)[] = [
    k ? { label: 'Stock value', value: Number(k.stockValue), money: true, note: `${plural(k.productCount, 'product')} · ${plural(k.batchCount, 'batch', 'batches')}`, icon: Boxes } : null,
    low.data ? { label: 'Needs reordering', value: low.data.length, note: out ? `${formatInt(out)} out of stock` : 'None out of stock', icon: AlertTriangle, tone: out ? 'bad' : low.data.length ? 'warn' : undefined, onClick: () => show('low') } : null,
    expiring.data
      ? { label: 'Expiring in 30 days or less', value: within30, note: expired ? `Plus ${plural(expired, 'expired batch', 'expired batches')} on the shelf` : 'Nothing expired on the shelf', icon: CalendarClock, tone: expired ? 'bad' : within30 ? 'warn' : undefined, onClick: () => show('expiring') }
      : null,
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Stock"
        sub="What is on the shelves, what is running low and what expires first."
        actions={
          can('catalogue.manage') && (
            <button type="button" className="btn btn-neutral btn-sm" onClick={() => setAdding(true)}>
              <Plus className="size-4" /> Add product
            </button>
          )
        }
      />
      {failed && <div className="alert alert-error alert-soft mb-6">{failed.message}</div>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">{tiles.map((t, i) => (t ? <KpiTile key={t.label} t={t} i={i} /> : <div key={i} className="skeleton h-28 rounded-2xl max-sm:first:col-span-2 sm:h-32" />))}</div>

      <div ref={attention} className="mt-4 sm:mt-6 scroll-mt-20">
        <Panel
          className="overflow-hidden"
          bodyClass=""
          title={
            <div className="min-w-0 max-sm:contents">
              <Segmented<AlertList> label="Needs attention" value={tab} onChange={(l) => l && setTab(l)} options={ALERT_LISTS.map((l) => ({ value: l, label: ALERT_INFO[l].label, count: data[l]?.length }))} />
              <p className="text-muted min-w-0 flex-1 text-xs sm:mt-2">{ALERT_INFO[tab].sub}</p>
            </div>
          }
          action={Boolean(data[tab]?.length) && <ViewAll label={`View all ${formatInt(data[tab]!.length)}`} onClick={() => open(tab)} />}
        >
          {!data[tab] ? (
            <TableSkeleton rows={SHORT} />
          ) : data[tab].length ? (
            <ShortList onOpen={() => open(tab)}>
              <AlertRows list={tab} data={data} limit={SHORT} />
            </ShortList>
          ) : (
            <AlertRows list={tab} data={data} />
          )}
        </Panel>
      </div>

      <div ref={table} className="mt-4 sm:mt-6">
        <Panel
          className="overflow-hidden"
          bodyClass=""
          title={
            <div>
              <h3 className="text-[15px] font-semibold">All stock</h3>
              {first.data && first.data.total > SHORT && (
                <p className="text-muted text-xs">
                  First {SHORT} of {plural(first.data.total, 'product')}
                </p>
              )}
            </div>
          }
          action={Boolean(first.data?.total) && <ViewAll label="View all stock" onClick={() => open('all')} />}
        >
          {!first.data ? (
            <TableSkeleton rows={SHORT} />
          ) : first.data.total === 0 ? (
            <div className="p-6">
              <EmptyState icon={PackageSearch} title="No products yet" text="Add the first product to start tracking stock." />
            </div>
          ) : (
            <ShortList onOpen={() => open('all')}>
              <StockTable rows={first.data.data} />
            </ShortList>
          )}
        </Panel>
      </div>

      <PopUp
        open={Boolean(view)}
        onClose={close}
        from={() => (view === 'all' ? table.current : attention.current)}
        title={productId ? 'Product details' : shown === 'all' ? 'All stock' : ALERT_INFO[shown].label}
        sub={productId ? undefined : shown === 'all' ? full.sub : ALERT_INFO[shown].sub}
        onBack={productId ? backToList : undefined}
        toolbar={!productId && shown === 'all' ? full.toolbar : undefined}
        footer={!productId && shown === 'all' ? full.footer : undefined}
        scrollKey={productId ?? (shown === 'all' ? full.scrollKey : shown)}
      >
        {productId ? (
          <div className="p-4 sm:p-6">
            <ProductView key={productId} id={productId} />
          </div>
        ) : shown === 'all' ? (
          full.body(openProduct)
        ) : data[shown] ? (
          <AlertRows list={shown} data={data} onOpen={openProduct} />
        ) : (
          <TableSkeleton />
        )}
      </PopUp>

      <ProductFormModal open={adding} onClose={() => setAdding(false)} onSaved={(p) => openProduct(p.id)} />
    </div>
  );
}

export function StockPage() {
  return (
    <RequirePermission needs={['stock.view']}>
      <StockScreen />
    </RequirePermission>
  );
}
