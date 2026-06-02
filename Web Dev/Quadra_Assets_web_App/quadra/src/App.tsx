import { useState } from 'react';
import Home from './pages/Home';
import DashboardLayout from './pages/DashboardLayout';

export default function App() {
  // Local state to track if user is logged in
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // CRUCIAL SWITCH BOARD: If true, completely swap out the view!
  if (isAuthenticated) {
    return <DashboardLayout onLogout={() => setIsAuthenticated(false)} />;
  }

  // If false, show the Home page and pass down the success function
  return <Home onLoginSuccess={() => setIsAuthenticated(true)} />;
}


