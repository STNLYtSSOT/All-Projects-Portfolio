/**
 * The audit log keeps records as they were stored, with ids. To show it in plain words the
 * API sends the names behind those ids along with each entry. This finds which are needed.
 */
import type { AuditEntry } from './schemas/insights.ts';

export const AUDIT_REFS = ['supplier', 'product', 'batch', 'location', 'category', 'bank', 'invoice', 'count', 'device', 'user'] as const;
export type AuditRef = (typeof AUDIT_REFS)[number];

const BY_KEY: Record<string, AuditRef> = {
  supplierId: 'supplier',
  productId: 'product',
  batchId: 'batch',
  locationId: 'location',
  fromLocationId: 'location',
  toLocationId: 'location',
  receivedIntoLocationId: 'location',
  defaultLocationId: 'location',
  categoryId: 'category',
  bankId: 'bank',
  invoiceId: 'invoice',
};

export function auditRefs(e: Pick<AuditEntry, 'entity' | 'entityId' | 'before' | 'after'>): { ref: AuditRef; id: string }[] {
  const found = new Map<string, AuditRef>();
  const own = AUDIT_REFS.find((r) => r === e.entity);
  if (own && e.entityId) found.set(e.entityId, own);
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        const ref = BY_KEY[k];
        if (ref && typeof x === 'string') found.set(x, ref);
        else walk(x);
      }
  };
  walk(e.before);
  walk(e.after);
  return [...found].map(([id, ref]) => ({ id, ref }));
}
