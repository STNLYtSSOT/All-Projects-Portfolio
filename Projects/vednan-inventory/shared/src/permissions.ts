/**
 * The Roles table from the product plan, as code. The server checks these on every
 * request (deny by default); the UI only uses them to hide what a role cannot use.
 */
import type { Register, Role } from './enums.ts';

export const PERMISSIONS = [
  'dashboard.view',
  'stock.view',
  'catalogue.manage', // products, categories, locations
  'catalogue.propose', // storekeeper can propose new products for approval
  'suppliers.view',
  'suppliers.manage',
  'invoices.view',
  'invoices.receive', // record medication/general invoices and receive them into stock
  'purchases.record', // record medication (amount only) and general purchases, without touching stock
  'stock.move', // issue, and move between places
  'counts.record',
  'adjustments.request',
  'adjustments.approve', // approve adjustments and stock counts (administrators only)
  'payments.view',
  'payments.record',
  'cheques.clear',
  'services.record', // services & allowances register
  'voids.request', // ask for an entry or payment to be voided
  'records.void', // approve a void someone else asked for (administrators only)
  'reports.export',
  'reports.export_stock_only', // storekeeper: stock reports only ("own area")
  'audit.view',
  'users.manage',
  'devices.manage',
  'settings.manage', // settings, banks, backups, restore
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = PERMISSIONS.filter((p) => p !== 'catalogue.propose' && p !== 'reports.export_stock_only');

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: ALL,
  manager: ALL.filter((p) => !['users.manage', 'devices.manage', 'settings.manage', 'adjustments.approve', 'records.void'].includes(p)),
  storekeeper: [
    'dashboard.view',
    'stock.view',
    'catalogue.propose',
    'suppliers.view',
    'suppliers.manage',
    'invoices.view',
    'invoices.receive',
    'payments.record', // pays for what they buy, on the same form
    'stock.move',
    'counts.record',
    'adjustments.request',
    'reports.export_stock_only',
  ],
  accounts: [
    'dashboard.view',
    'stock.view',
    'suppliers.view',
    'suppliers.manage',
    'invoices.view',
    'purchases.record',
    'payments.view',
    'payments.record',
    'cheques.clear',
    'services.record',
    'reports.export',
  ],
  viewer: [
    'dashboard.view',
    'stock.view',
    'suppliers.view',
    'invoices.view',
    'payments.view',
    'reports.export',
  ],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** True if the role has at least one of the permissions. */
export function canAny(role: Role, permissions: readonly Permission[]): boolean {
  return permissions.some((p) => can(role, p));
}

/** Who can add to, and correct, a register. Lines that move stock also need invoices.receive. */
export function canRecordRegister(role: Role, register: Register): boolean {
  return register === 'service' ? can(role, 'services.record') : can(role, 'invoices.receive') || can(role, 'purchases.record');
}

/** Reports a storekeeper may export (their "own area"). */
export const STOCK_REPORTS = ['stock-valuation', 'expiry-losses', 'movement-history'] as const;
