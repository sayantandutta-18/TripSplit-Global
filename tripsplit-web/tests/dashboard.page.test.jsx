import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { DashboardPage } = await import('../src/features/groups/DashboardPage.jsx');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage', () => {
  beforeAll(() => {
    server.listen({ onUnhandledRequest: 'error' });
  });

  afterEach(() => {
    server.resetHandlers();
    useAuthStore.setState({ user: null, accessToken: null, status: 'idle' });
  });

  afterAll(() => {
    server.close();
    vi.unstubAllEnvs();
  });

  it('shows loading state and then renders groups list', async () => {
    let resolveFetch;
    const pending = new Promise((resolve) => {
      resolveFetch = resolve;
    });

    server.use(
      http.get(`${API}/groups`, async () => {
        await pending;
        return HttpResponse.json({
          items: [
            { _id: 'g1', name: 'Tokyo Trip', baseCurrency: 'JPY' },
            { _id: 'g2', name: 'Goa Weekend', baseCurrency: 'INR' },
          ],
          nextCursor: null,
        });
      }),
    );

    renderDashboard();

    expect(screen.getByRole('heading', { name: 'My trips' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading...');

    resolveFetch();

    expect(await screen.findByText('Tokyo Trip')).toBeInTheDocument();
    expect(screen.getByText('JPY')).toBeInTheDocument();
    expect(screen.getByText('Goa Weekend')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tokyo Trip/ })).toHaveAttribute('href', '/groups/g1');
  });

  it('shows empty state with links to /groups/new and /groups/join', async () => {
    server.use(
      http.get(`${API}/groups`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );

    renderDashboard();

    expect(await screen.findByText('No trips yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New trip' })).toHaveAttribute('href', '/groups/new');
    expect(screen.getByRole('link', { name: 'Join with invite' })).toHaveAttribute(
      'href',
      '/groups/join',
    );
  });

  it('shows error state and refetches when Retry is clicked', async () => {
    const user = userEvent.setup();
    let calls = 0;

    server.use(
      http.get(`${API}/groups`, () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json({ error: { message: 'Boom' } }, { status: 500 });
        }
        return HttpResponse.json({
          items: [{ _id: 'g1', name: 'Recovered Trip', baseCurrency: 'USD' }],
          nextCursor: null,
        });
      }),
    );

    renderDashboard();

    expect(await screen.findByText('Could not load your trips. Try again.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Recovered Trip')).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});
