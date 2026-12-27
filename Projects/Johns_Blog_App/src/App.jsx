import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider, Routes, Route, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import ScrollToTop from './components/ScrollToTop';
import Home from './pages/Home';
import Articles from './pages/Articles';
import ArticleDetail from './pages/ArticleDetail';
import ArticleModal from './pages/ArticleModal';
import About from './pages/About';
import Unsubscribe from './pages/Unsubscribe';

// Admin: downloaded only when someone opens /admin, so readers don't wait for the editor
const AdminLayout = lazy(() => import('./admin/AdminLayout'));
const AdminLogin = lazy(() => import('./admin/AdminLogin'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Dashboard = lazy(() => import('./admin/Dashboard'));
const ArticleEditor = lazy(() => import('./admin/ArticleEditor'));
const ArticlesManager = lazy(() => import('./admin/ArticlesManager'));
const SubscribersManager = lazy(() => import('./admin/SubscribersManager'));
const HomepageManager = lazy(() => import('./admin/HomepageManager'));
const AboutPageManager = lazy(() => import('./admin/AboutPageManager'));
const CategoriesManager = lazy(() => import('./admin/CategoriesManager'));
const SiteSettingsManager = lazy(() => import('./admin/SiteSettingsManager'));


function AppRoutes() {
  const location = useLocation();
  const backgroundLocation = location.state?.backgroundLocation;

  return (
    <Suspense fallback={<div className="min-h-screen pt-32 px-8 text-center font-bold text-slate-900">Loading…</div>}>
      <ScrollToTop pathname={(backgroundLocation || location).pathname} />

      <Routes location={backgroundLocation || location}>
        {/* PUBLIC ROUTES */}
        <Route path="/" element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="articles" element={<Articles />} />
          <Route path="articles/:slug" element={<ArticleDetail />} />
          <Route path="about" element={<About />} />
          <Route path="unsubscribe/:token" element={<Unsubscribe />} />
        </Route>

        {/* UNPROTECTED ADMIN LOGIN */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/reset-password" element={<ResetPassword />} />

        {/* PROTECTED ADMIN ROUTES */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="articles" element={<ArticlesManager />} />
          <Route path="editor" element={<ArticleEditor />} />
          <Route path="editor/:id" element={<ArticleEditor />} />
          <Route path="subscribers" element={<SubscribersManager />} />
          <Route path="homepage" element={<HomepageManager />} />
          <Route path="about-page" element={<AboutPageManager />} />
          <Route path="categories" element={<CategoriesManager />} />
          <Route path="settings" element={<SiteSettingsManager />} />
        </Route>
      </Routes>

      {/* Modal, rendered on top only when navigation carried a background location */}
      {backgroundLocation && (
        <Routes>
          <Route path="/articles/:slug" element={<ArticleModal />} />
        </Routes>
      )}
    </Suspense>
  );
}

// A router object (rather than <BrowserRouter>) is what lets the editor catch
// someone leaving with unsaved work.
const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }]);

export default function App() {
  return <RouterProvider router={router} />;
}
