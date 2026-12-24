/**
 * Whole lists, for the places that need every record: a drop-down of medicines must hold the
 * 300th one too, not only the first page.
 */
import { MOST_PER_PAGE, type ResponseOf } from '@vednan/shared';
import { api } from './api.ts';

type Page = { data: { id: string }[]; total: number };

/** Ask for the first hundred, which is everything while a list is short, and only then for bigger pages. */
async function everyPage<T extends Page>(ask: (page: number, limit: number) => Promise<T>): Promise<T> {
  const first = await ask(1, 100);
  if (first.total <= first.data.length) return first;
  const pages = await Promise.all(Array.from({ length: Math.ceil(first.total / MOST_PER_PAGE) }, (_, i) => ask(i + 1, MOST_PER_PAGE)));
  // Something added in between shifts the pages, so one record can come twice.
  const seen = new Map(pages.flatMap((p) => p.data).map((r) => [r.id, r]));
  return { ...pages[0]!, data: [...seen.values()] };
}

type ProductFilter = { active?: 'true'; locationId?: string };
export const allProducts = (filter: ProductFilter = {}): Promise<ResponseOf<'listProducts'>> => everyPage((page, limit) => api('listProducts', { query: { ...filter, sort: 'name', page, limit } }));
export const allSuppliers = (filter: { active?: 'true'; kind?: 'medical' | 'general' }): Promise<ResponseOf<'listSuppliers'>> => everyPage((page, limit) => api('listSuppliers', { query: { ...filter, page, limit } }));
export const allUsers = (): Promise<ResponseOf<'listUsers'>> => everyPage((page, limit) => api('listUsers', { query: { page, limit } }));
export const allPendingCheques = (): Promise<ResponseOf<'listCheques'>> => everyPage((page, limit) => api('listCheques', { query: { status: 'pending', page, limit } }));
