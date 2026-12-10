import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { MembersTab } = await import('../src/features/members/MembersTab.jsx');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderMembersTab(membershipRole = 'owner') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MembersTab groupId="g1" membershipRole={membershipRole} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('MembersTab', () => {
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

  it('renders displayName, role badges, Member fallback, and owner Remove flow with Confirm', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      user: { _id: 'u1', name: 'Alice' },
      accessToken: 'tok',
      status: 'authenticated',
    });

    let members = [
      { userId: 'u1', displayName: 'Alice', role: 'owner', joinedAt: '2026-01-01T00:00:00.000Z' },
      { userId: 'u2', displayName: 'Bob', role: 'member', joinedAt: '2026-01-02T00:00:00.000Z' },
      { userId: 'u3', displayName: '', role: 'member', joinedAt: '2026-01-03T00:00:00.000Z' },
    ];

    server.use(
      http.get(`${API}/groups/g1/members`, () =>
        HttpResponse.json({ items: [...members], nextCursor: null }),
      ),
      http.delete(`${API}/groups/g1/members/u2`, () => {
        members = members.filter((m) => m.userId !== 'u2');
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderMembersTab('owner');

    expect(await screen.findByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Owner')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    // u3 has empty displayName -> "Member" fallback, plus role badges "Member"
    expect(screen.getAllByText('Member').length).toBeGreaterThanOrEqual(3);

    // Owner sees Remove only on other 2 members, not on self
    const removeButtons = screen.getAllByRole('button', { name: 'Remove' });
    expect(removeButtons).toHaveLength(2);

    await user.click(removeButtons[0]);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(screen.queryByText('Bob')).not.toBeInTheDocument();
    });
  });

  it('hides Remove buttons for non-owner', async () => {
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
    );

    renderMembersTab('member');

    expect(await screen.findByText('Alice')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });
});
