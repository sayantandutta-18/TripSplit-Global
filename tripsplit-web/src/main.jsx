import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './app/ErrorBoundary.jsx';
import { Providers } from './app/providers.jsx';
import { AppRoutes } from './app/routes.jsx';
import { initSentry } from './lib/sentry.js';
import './index.css';

initSentry();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <Providers>
        <AppRoutes />
      </Providers>
    </ErrorBoundary>
  </StrictMode>,
);
