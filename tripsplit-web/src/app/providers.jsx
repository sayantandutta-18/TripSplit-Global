import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { queryClient } from '../api/queryClient.js';
import { SessionGate } from './SessionGate.jsx';

export function Providers({ children }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessionGate>{children}</SessionGate>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
