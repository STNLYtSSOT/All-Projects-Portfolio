import '@fontsource-variable/inter-tight';
import '@fontsource-variable/manrope';
import '@fontsource/newsreader/400-italic.css';
import '@fontsource/newsreader/500-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/index.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { isApiError } from './lib/api.ts';
import { listenForInstall } from './lib/install.ts';
import { listenForNotifications } from './lib/phone-alerts.ts';
import { sessionKey } from './lib/session.tsx';
import { router } from './router.tsx';

const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !isApiError(err) && count < 2,
    },
  },
});

// Any 401 means the session ended (idle timeout, admin sign-out): drop it so the app returns to sign-in.
queryClient.getQueryCache().subscribe((event) => {
  if (event.type === 'updated' && isApiError(event.action.type === 'error' ? event.action.error : null, 'UNAUTHENTICATED') && event.query.queryKey[0] !== sessionKey[0])
    queryClient.setQueryData(sessionKey, null);
});

listenForInstall();
listenForNotifications((page) => void router.navigate(page));

async function boot() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { startMockApi } = await import('./mocks/browser.ts');
    await startMockApi();
  } else if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    // Only makes the app open quickly and explain itself offline; see public/sw.js. The demo has its own.
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <MotionConfig reducedMotion="user">
          <RouterProvider router={router} />
        </MotionConfig>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void boot();
