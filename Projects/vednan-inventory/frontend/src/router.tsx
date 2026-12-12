/**
 * Routes. Each area loads on demand so the public landing page stays light
 * and staff devices only download the app once they sign in.
 */
import { createBrowserRouter, Navigate } from 'react-router';
import { NAV } from './components/shell/nav.ts';
import { NotFoundInApp, RouteError } from './pages/RouteError.tsx';

/** Screens that exist; the rest of the menu shows a placeholder until its day. */
const BUILT = new Set(['/app', '/app/stock', '/app/suppliers', '/app/registers', '/app/receive', '/app/issue', '/app/payments', '/app/counts', '/app/reports', '/app/audit', '/app/settings']);

export const router = createBrowserRouter([
  { path: '/', lazy: () => import('./pages/Landing.tsx').then((m) => ({ Component: m.LandingPage })) },
  { path: '/sign-in', lazy: () => import('./pages/SignIn.tsx').then((m) => ({ Component: m.SignInPage })) },
  {
    path: '/app',
    lazy: () => import('./pages/AppRoot.tsx').then((m) => ({ Component: m.AppRoot })),
    errorElement: <RouteError />,
    children: [
      {
        // Errors in one screen show inside the app frame, so the menu still works.
        errorElement: <RouteError />,
        children: [
      { index: true, lazy: () => import('./pages/Dashboard.tsx').then((m) => ({ Component: m.DashboardPage })) },
      { path: 'stock', lazy: () => import('./pages/Stock.tsx').then((m) => ({ Component: m.StockPage })) },
      { path: 'stock/:id', lazy: () => import('./pages/ProductDetail.tsx').then((m) => ({ Component: m.ProductDetailPage })) },
      { path: 'suppliers', lazy: () => import('./pages/Suppliers.tsx').then((m) => ({ Component: m.SuppliersPage })) },
      { path: 'suppliers/:id', lazy: () => import('./pages/SupplierDetail.tsx').then((m) => ({ Component: m.SupplierDetailPage })) },
      { path: 'registers', lazy: () => import('./pages/Registers.tsx').then((m) => ({ Component: m.RegistersPage })) },
      { path: 'registers/:id', lazy: () => import('./pages/InvoiceDetail.tsx').then((m) => ({ Component: m.InvoiceDetailPage })) },
      { path: 'receive', lazy: () => import('./pages/ReceiveStock.tsx').then((m) => ({ Component: m.ReceiveStockPage })) },
      { path: 'issue', lazy: () => import('./pages/IssueStock.tsx').then((m) => ({ Component: m.IssueStockPage })) },
      { path: 'payments', lazy: () => import('./pages/Payments.tsx').then((m) => ({ Component: m.PaymentsPage })) },
      { path: 'counts', lazy: () => import('./pages/Counts.tsx').then((m) => ({ Component: m.CountsPage })) },
      { path: 'counts/:id', lazy: () => import('./pages/CountDetail.tsx').then((m) => ({ Component: m.CountDetailPage })) },
      { path: 'reports', lazy: () => import('./pages/Reports.tsx').then((m) => ({ Component: m.ReportsPage })) },
      { path: 'audit', lazy: () => import('./pages/AuditLog.tsx').then((m) => ({ Component: m.AuditLogPage })) },
      { path: 'settings', lazy: () => import('./pages/Settings.tsx').then((m) => ({ Component: m.SettingsPage })) },
      ...NAV.filter((n) => !BUILT.has(n.to)).map((n) => ({
        path: n.to.replace('/app/', ''),
        lazy: () => import('./pages/Placeholder.tsx').then((m) => ({ Component: () => <m.GuardedPlaceholder item={n} /> })),
      })),
      { path: '*', element: <NotFoundInApp /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
