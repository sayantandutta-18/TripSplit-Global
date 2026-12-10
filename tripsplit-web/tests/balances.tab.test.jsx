import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { BalancesTab } = await import('../src/features/settlements/BalancesTab.jsx');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

const MEMBERS = [
  { userId: 'u1', displayName: 'Alice' },
  { userId: 'u2', displayName: 'Bob' },
  { userId: 'u3', displayName: 'Carol' },
];

function renderBalancesTab(props = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <BalancesTab
        groupId="g1"
        baseCurrency="USD"
        members={MEMBERS}
        membershipRole="member"
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('BalancesTab', () => {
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

  it('shows formatted balances with sign labels and Record payment button only for fromUser', async () => {
    useAuthStore.setState({
      user: { _id: 'u2', name: 'Bob' },
      accessToken: 'tok',
      status: 'authenticated',
    });

    server.use(
      http.get(`${API}/groups/g1/balances`, () =>
        HttpResponse.json({
          currency: 'USD',
          balances: [
            { userId: 'u1', displayName: 'Alice', netBaseMinor: 5000 },
            { userId: 'u2', displayName: 'Bob', netBaseMinor: -3000 },
            { userId: 'u3', displayName: 'Carol', netBaseMinor: -2000 },
          ],
          suggestedTransfers: [],
        }),
      ),
      http.get(`${API}/groups/g1/settlements/suggested`, () =>
        HttpResponse.json({
          currency: 'USD',
          suggestedTransfers: [
            { fromUser: 'u2', toUser: 'u1', amountBaseMinor: 3000 },
            { fromUser: 'u3', toUser: 'u1', amountBaseMinor: 2000 },
          ],
        }),
      ),
    );

    renderBalancesTab();

    expect(await screen.findByText('50.00 USD · owed to them')).toBeInTheDocument();
    expect(screen.getByText('30.00 USD · they owe')).toBeInTheDocument();
    expect(screen.getByText('20.00 USD · they owe')).toBeInTheDocument();

    expect(screen.getByText('Bob pays Alice 30.00 USD')).toBeInTheDocument();
    expect(screen.getByText('Carol pays Alice 20.00 USD')).toBeInTheDocument();

    // Bob (u2) is non-owner, so only 1 Record payment button (for u2 -> u1) is shown
    expect(screen.getAllByRole('button', { name: 'Record payment' })).toHaveLength(1);
  });

  it('shows "All settled up" when there are no suggested transfers', async () => {
    useAuthStore.setState({
      user: { _id: 'u1', name: 'Alice' },
      accessToken: 'tok',
      status: 'authenticated',
    });

    server.use(
      http.get(`${API}/groups/g1/balances`, () =>
        HttpResponse.json({
          currency: 'USD',
          balances: [{ userId: 'u1', displayName: 'Alice', netBaseMinor: 0 }],
          suggestedTransfers: [],
        }),
      ),
      http.get(`${API}/groups/g1/settlements/suggested`, () =>
        HttpResponse.json({ currency: 'USD', suggestedTransfers: [] }),
      ),
    );

    renderBalancesTab();

    expect(await screen.findByText('0.00 USD · settled')).toBeInTheDocument();
    expect(screen.getByText('All settled up')).toBeInTheDocument();
  });
});
