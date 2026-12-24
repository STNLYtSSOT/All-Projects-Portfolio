import type { Permission } from '@vednan/shared';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  BookOpenText,
  ClipboardCheck,
  Boxes,
  FileBarChart,
  LayoutDashboard,
  ScrollText,
  Settings,
  ShoppingBag,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown when the role has any of these. */
  needs: readonly Permission[];
  /** Shown in the phone bottom bar. */
  primary?: boolean;
  group: 'Daily work' | 'Money' | 'Insight' | 'Admin';
}

export const NAV: NavItem[] = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, needs: ['dashboard.view'], primary: true, group: 'Daily work' },
  { to: '/app/stock', label: 'Stock', icon: Boxes, needs: ['stock.view'], primary: true, group: 'Daily work' },
  { to: '/app/receive', label: 'Receive stock', icon: ArrowDownToLine, needs: ['invoices.receive'], primary: true, group: 'Daily work' },
  { to: '/app/purchase', label: 'Record purchase', icon: ShoppingBag, needs: ['invoices.receive', 'purchases.record'], group: 'Daily work' },
  { to: '/app/issue', label: 'Issue stock', icon: ArrowUpFromLine, needs: ['stock.move'], primary: true, group: 'Daily work' },
  { to: '/app/transfer', label: 'Move stock', icon: ArrowLeftRight, needs: ['stock.move'], group: 'Daily work' },
  { to: '/app/counts', label: 'Counts & adjustments', icon: ClipboardCheck, needs: ['counts.record', 'adjustments.request', 'adjustments.approve'], group: 'Daily work' },
  { to: '/app/registers', label: 'Registers', icon: BookOpenText, needs: ['invoices.view'], group: 'Money' },
  { to: '/app/payments', label: 'Payments & cheques', icon: Wallet, needs: ['payments.view'], primary: true, group: 'Money' },
  { to: '/app/suppliers', label: 'Suppliers', icon: Truck, needs: ['suppliers.view'], group: 'Money' },
  { to: '/app/reports', label: 'Reports', icon: FileBarChart, needs: ['reports.export', 'reports.export_stock_only'], group: 'Insight' },
  { to: '/app/audit', label: 'Audit log', icon: ScrollText, needs: ['audit.view'], group: 'Insight' },
  { to: '/app/settings', label: 'Users & settings', icon: Settings, needs: ['users.manage', 'settings.manage', 'catalogue.manage'], group: 'Admin' },
];
