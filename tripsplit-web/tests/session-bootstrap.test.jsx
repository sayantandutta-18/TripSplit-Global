import { StrictMode } from 'react';
import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { SessionGate } = await import('../src/app/SessionGate.jsx');
const { AppRoutes } = await import('../src/app/routes.jsx');
const { useAuthStore } = await import('../src/stores/authStore.js');
const { resetSessionBootstrap } = await import('../src/features/auth/useSessionBootstrap.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderAppAtRoot(useStrictMode = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <SessionGate>
          <AppRoutes />
        </SessionGate>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return render(useStrictMode ? <StrictMode>{tree}</StrictMode> : tree);
}

describe('Session bootstrap', () => {
  beforeAll(() => {
    server.listen({ onUnhandledRequest: 'error' });
  });

  afterEach(() => {
    server.resetHandlers();
    resetSessionBootstrap();
    useAuthStore.setState({ user: null, accessToken: null, status: 'idle' });
  });

  afterAll(() => {
    server.close();
    vi.unstubAllEnvs();
  });

  it('restores session when /auth/refresh and /auth/me succeed and lands on /', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () => HttpResponse.json({ accessToken: 'boot-token' })),
      http.get(`${API}/auth/me`, ({ request }) => {
        expect(request.headers.get('authorization')).toBe('Bearer boot-token');
        return HttpResponse.json({
          user: { _id: 'u1', name: 'Alice', email: 'alice@example.com' },
        });
      }),
      http.get(`${API}/groups`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );

    renderAppAtRoot();

    expect(await screen.findByRole('heading', { name: 'My trips' })).toBeInTheDocument();
    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.accessToken).toBe('boot-token');
    expect(state.user.email).toBe('alice@example.com');
  });

  it('sets status anonymous and redirects / to /login when /auth/refresh returns 401', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json({ error: { code: 'REFRESH_INVALID' } }, { status: 401 }),
      ),
    );

    renderAppAtRoot();

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

  it('shows Loading... with role=status while pending and does not redirect to /login', async () => {
    let resolveRefresh;
    const pending = new Promise((resolve) => {
      resolveRefresh = resolve;
    });

    server.use(
      http.post(`${API}/auth/refresh`, async () => {
        await pending;
        return HttpResponse.json({ error: { code: 'REFRESH_INVALID' } }, { status: 401 });
      }),
    );

    renderAppAtRoot();

    expect(screen.getByRole('status')).toHaveTextContent('Loading...');
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();

    resolveRefresh();
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('runs /auth/refresh exactly once under StrictMode double-mount', async () => {
    let refreshCalls = 0;

    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshCalls += 1;
        return HttpResponse.json({ accessToken: 'strict-token' });
      }),
      http.get(`${API}/auth/me`, () =>
        HttpResponse.json({ user: { _id: 'u1', name: 'Alice', email: 'alice@example.com' } }),
      ),
      http.get(`${API}/groups`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );

    renderAppAtRoot(true);

    expect(await screen.findByRole('heading', { name: 'My trips' })).toBeInTheDocument();
    expect(refreshCalls).toBe(1);
  });

  it('does not trigger interceptor retry loop on /auth/refresh 401 (exactly 1 call)', async () => {
    let refreshCalls = 0;

    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshCalls += 1;
        return HttpResponse.json({ error: { code: 'REFRESH_INVALID' } }, { status: 401 });
      }),
    );

    renderAppAtRoot();

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('anonymous');
    });
    expect(refreshCalls).toBe(1);
  });
});
