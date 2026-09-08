import { BrowserRouter, Routes, Route } from 'react-router-dom';

//imported components and pages
import ScrollToTop from './components/ScrollToTop';
import Layout from './components/Layout';
import Home from './pages/Home';
import Articles from './pages/Articles';
import About from './pages/About';



export default function App() {
  return (
    <BrowserRouter>
      
      {/* ScrollToTop ensures that when navigating to a new route, the page scrolls to the top */}
      <ScrollToTop />

      <Routes>
        {/* The Layout component wraps everything. 
            The yellow Nav and blue Footer  visible on all  child routes. */}
        <Route path="/" element={<Layout />}>
          
          {/* Default route (Home Page) */}
          <Route index element={<Home />} />
          
          {/* Articles Page Route */}
          <Route path="articles" element={<Articles />} />
          
          {/* About Page Route */}
          <Route path="about" element={<About />} />
          
        </Route>
      </Routes>
    </BrowserRouter>
  );
}