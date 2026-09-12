import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import ScrollToTop from './components/ScrollToTop';
import Home from './pages/Home';
import Articles from './pages/Articles';
import ArticleDetail from './pages/ArticleDetail';
import ArticleModal from './pages/ArticleModal';
import About from './pages/About';
import Unsubscribe from './pages/Unsubscribe';

// Admin
import AdminLayout from './admin/AdminLayout';
import AdminLogin from './admin/AdminLogin';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './admin/Dashboard';
import ArticleEditor from './admin/ArticleEditor';
import ArticlesManager from './admin/ArticlesManager';
import SubscribersManager from './admin/SubscribersManager';
import HomepageManager from './admin/HomepageManager';
import AboutPageManager from './admin/AboutPageManager';
import CategoriesManager from './admin/CategoriesManager';
import SiteSettingsManager from './admin/SiteSettingsManager';


function AppRoutes() {
  const location = useLocation();
  const backgroundLocation = location.state?.backgroundLocation;

  return (
    <>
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
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
