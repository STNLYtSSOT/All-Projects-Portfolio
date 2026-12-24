/**
 * Routes. Each area loads on demand so the public landing page stays light
 * and staff devices only download the app once they sign in.
 */
import { createBrowserRouter, Navigate } from 'react-router';
import { NAV } from './components/shell/nav.ts';

export const router = createBrowserRouter([
  { path: '/', lazy: () => import('./pages/Landing.tsx').then((m) => ({ Component: m.LandingPage })) },
  { path: '/sign-in', lazy: () => import('./pages/SignIn.tsx').then((m) => ({ Component: m.SignInPage })) },
  {
    path: '/app',
    lazy: () => import('./pages/AppRoot.tsx').then((m) => ({ Component: m.AppRoot })),
    children: [
      { index: true, lazy: () => import('./pages/Home.tsx').then((m) => ({ Component: m.HomePage })) },
      ...NAV.filter((n) => n.to !== '/app').map((n) => ({
        path: n.to.replace('/app/', ''),
        lazy: () => import('./pages/Placeholder.tsx').then((m) => ({ Component: () => <m.GuardedPlaceholder item={n} /> })),
      })),
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
