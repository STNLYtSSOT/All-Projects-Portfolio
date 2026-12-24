/**
 * Routes. Each area loads on demand so the public landing page stays light
 * and staff devices only download the app once they sign in.
 */
import { createBrowserRouter, Navigate } from 'react-router';
import { NotFoundInApp, RouteError } from './pages/RouteError.tsx';

/** Shown for the moment a screen's code is loading on first visit (the page's own skeletons follow). */
function Loading() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading">
      <span className="loading loading-spinner loading-md text-base-content/40" />
    </div>
  );
}

export const router = createBrowserRouter([
  {
    HydrateFallback: Loading,
    children: [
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
      { path: 'registers/:id/edit', lazy: () => import('./pages/EditEntry.tsx').then((m) => ({ Component: m.EditEntryPage })) },
      { path: 'purchase', lazy: () => import('./pages/RecordPurchase.tsx').then((m) => ({ Component: m.RecordPurchasePage })) },
      { path: 'receive', lazy: () => import('./pages/ReceiveStock.tsx').then((m) => ({ Component: m.ReceiveStockPage })) },
      { path: 'issue', lazy: () => import('./pages/IssueStock.tsx').then((m) => ({ Component: m.IssueStockPage })) },
      { path: 'transfer', lazy: () => import('./pages/MoveStock.tsx').then((m) => ({ Component: m.MoveStockPage })) },
      { path: 'payments', lazy: () => import('./pages/Payments.tsx').then((m) => ({ Component: m.PaymentsPage })) },
      { path: 'counts', lazy: () => import('./pages/Counts.tsx').then((m) => ({ Component: m.CountsPage })) },
      { path: 'counts/:id', lazy: () => import('./pages/CountDetail.tsx').then((m) => ({ Component: m.CountDetailPage })) },
      { path: 'reports', lazy: () => import('./pages/Reports.tsx').then((m) => ({ Component: m.ReportsPage })) },
      { path: 'audit', lazy: () => import('./pages/AuditLog.tsx').then((m) => ({ Component: m.AuditLogPage })) },
      { path: 'settings', lazy: () => import('./pages/Settings.tsx').then((m) => ({ Component: m.SettingsPage })) },
      { path: '*', element: <NotFoundInApp /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
