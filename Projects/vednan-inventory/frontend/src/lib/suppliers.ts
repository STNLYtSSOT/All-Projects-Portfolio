/** The clinic keeps separate supplier lists: a form only offers the list its register buys from. */
import { useQuery } from '@tanstack/react-query';
import type { Register, SupplierKind } from '@vednan/shared';
import { api } from './api.ts';

/** Services and allowances have no supplier, so no list. */
const KIND: Record<Register, SupplierKind | undefined> = { medication: 'medical', general: 'general', service: undefined };

export function useSupplierPicker(register: Register | undefined) {
  const kind = register && KIND[register];
  return useQuery({ queryKey: ['suppliers', 'picker', kind], queryFn: () => api('listSuppliers', { query: { limit: 100, active: 'true', kind } }), enabled: !!kind });
}

export const SUPPLIER_LIST_HINT: Partial<Record<Register, string>> = {
  medication: 'From your medication suppliers',
  general: 'From your general suppliers',
};
