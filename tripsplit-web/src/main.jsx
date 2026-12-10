import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Providers } from './app/providers.jsx';
import { AppRoutes } from './app/routes.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Providers>
      <AppRoutes />
    </Providers>
  </StrictMode>,
);
