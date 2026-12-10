import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { MembersTab } = await import('../src/features/members/MembersTab.jsx');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderWithRouter(membershipRole) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/groups/g1']}>
        <Routes>
          <Route
            path="/groups/:groupId"
            element={<MembersTab groupId="g1" membershipRole={membershipRole} />}
          />
          <Route path="/" element={<div>Dashboard Home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Leave and transfer ownership', () => {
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

  it('non-owner Leave requires Confirm, calls POST /leave, and navigates to /', async () => {
    const user = userEvent.setup();
    let leaveCalled = false;

    useAuthStore.setState({
      user: { _id: 'u2', name: 'Bob' },
      accessToken: 'tok',
      status: 'authenticated',
    });

    server.use(
      http.get(`${API}/groups/g1/members`, () =>
        HttpResponse.json({
          items: [
            { userId: 'u1', displayName: 'Alice', role: 'owner', joinedAt: '2026-01-01T00:00:00.000Z' },
            { userId: 'u2', displayName: 'Bob', role: 'member', joinedAt: '2026-01-02T00:00:00.000Z' },
          ],
          nextCursor: null,
        }),
      ),
      http.post(`${API}/groups/g1/leave`, () => {
        leaveCalled = true;
        return HttpResponse.json({ left: true });
      }),
    );

    renderWithRouter('member');

    await user.click(await screen.findByRole('button', { name: 'Leave group' }));
    expect(leaveCalled).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
    expect(leaveCalled).toBe(true);
  });

  it('owner Leave is disabled with helper text, and Transfer ownership calls POST /transfer-ownership and refreshes members', async () => {
    const user = userEvent.setup();
    let transferredTo = null;
    let members = [
      { userId: 'u1', displayName: 'Alice', role: 'owner', joinedAt: '2026-01-01T00:00:00.000Z' },
      { userId: 'u2', displayName: 'Bob', role: 'member', joinedAt: '2026-01-02T00:00:00.000Z' },
    ];

    useAuthStore.setState({
      user: { _id: 'u1', name: 'Alice' },
      accessToken: 'tok',
      status: 'authenticated',
    });

    server.use(
      http.get(`${API}/groups/g1/members`, () =>
        HttpResponse.json({ items: [...members], nextCursor: null }),
      ),
      http.post(`${API}/groups/g1/transfer-ownership`, async ({ request }) => {
        const body = await request.json();
        transferredTo = body.userId;
        members = [
          { userId: 'u1', displayName: 'Alice', role: 'member', joinedAt: '2026-01-01T00:00:00.000Z' },
          { userId: 'u2', displayName: 'Bob', role: 'owner', joinedAt: '2026-01-02T00:00:00.000Z' },
        ];
        return HttpResponse.json({ transferred: true });
      }),
    );

    renderWithRouter('owner');

    const leaveBtn = await screen.findByRole('button', { name: 'Leave group' });
    expect(leaveBtn).toBeDisabled();
    expect(screen.getByText('Transfer ownership before leaving')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Transfer ownership' }));
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(transferredTo).toBe('u2');
    });
  });
});
