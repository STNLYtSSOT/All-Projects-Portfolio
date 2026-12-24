/** The clinic keeps separate supplier lists: a form only offers the list its register buys from. */
import { useQuery } from '@tanstack/react-query';
import type { Register, SupplierKind } from '@vednan/shared';
import { api } from './api.ts';

export const supplierKindFor = (register: Register): SupplierKind => (register === 'medication' ? 'medical' : register);

export function useSupplierPicker(register: Register | undefined) {
  const kind = register && supplierKindFor(register);
  return useQuery({ queryKey: ['suppliers', 'picker', kind], queryFn: () => api('listSuppliers', { query: { limit: 100, active: 'true', kind } }), enabled: !!kind });
}

export const SUPPLIER_LIST_HINT: Record<Register, string> = {
  medication: 'From your medication suppliers',
  general: 'From your general suppliers',
  service: 'From your service providers',
};
