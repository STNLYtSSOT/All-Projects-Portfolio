import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css' 

// After a new version is deployed, a page left open may ask for files that no
// longer exist. Reload once to pick up the new version.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('reloaded-at') || 0)
  if (Date.now() - last < 60000) return
  sessionStorage.setItem('reloaded-at', String(Date.now()))
  window.location.reload()
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
