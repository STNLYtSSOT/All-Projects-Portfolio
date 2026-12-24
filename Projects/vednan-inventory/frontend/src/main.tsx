import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles/index.css';

async function boot() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { startMockApi } = await import('./mocks/browser.ts');
    await startMockApi();
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
