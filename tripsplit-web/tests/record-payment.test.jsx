import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
];

function renderTab() {
  useAuthStore.setState({
    user: { _id: 'u2', name: 'Bob' },
    accessToken: 'tok',
    status: 'authenticated',
  });

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <BalancesTab groupId="g1" baseCurrency="USD" members={MEMBERS} membershipRole="member" />
    </QueryClientProvider>,
  );
}

function setupBalancesHandlers() {
  return [
    http.get(`${API}/groups/g1/balances`, () =>
      HttpResponse.json({
        currency: 'USD',
        balances: [
          { userId: 'u1', displayName: 'Alice', netBaseMinor: 5000 },
          { userId: 'u2', displayName: 'Bob', netBaseMinor: -5000 },
        ],
      }),
    ),
    http.get(`${API}/groups/g1/settlements/suggested`, () =>
      HttpResponse.json({
        currency: 'USD',
        suggestedTransfers: [{ fromUser: 'u2', toUser: 'u1', amountBaseMinor: 5000 }],
      }),
    ),
  ];
}

describe('RecordPaymentDialog', () => {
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

  it('prefills amount, sends Idempotency-Key header, reuses key on retry, and closes on success', async () => {
    const user = userEvent.setup();
    const seenKeys = [];
    let attempt = 0;

    server.use(
      ...setupBalancesHandlers(),
      http.get(`${API}/groups/g1/settlements`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
      http.post(`${API}/groups/g1/settlements`, ({ request }) => {
        attempt += 1;
        seenKeys.push(request.headers.get('idempotency-key'));
        if (attempt === 1) {
          return HttpResponse.json({ error: { message: 'Temporary failure' } }, { status: 500 });
        }
        return HttpResponse.json(
          {
            settlement: {
              id: 's1',
              fromUserId: 'u2',
              toUserId: 'u1',
              amountBaseMinor: 5000,
              spentOn: '2026-01-10',
            },
            replayed: false,
          },
          { status: 201 },
        );
      }),
    );

    renderTab();

    await user.click(await screen.findByRole('button', { name: 'Record payment' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveValue('50.00');

    await user.click(screen.getByRole('button', { name: 'Confirm payment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Temporary failure');

    await user.click(screen.getByRole('button', { name: 'Confirm payment' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Payment recorded');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(seenKeys[1]).toBe(seenKeys[0]);
  });

  it('shows specific message on 409 IDEMPOTENCY_KEY_REUSED', async () => {
    const user = userEvent.setup();

    server.use(
      ...setupBalancesHandlers(),
      http.post(`${API}/groups/g1/settlements`, () =>
        HttpResponse.json(
          { error: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'Conflict' } },
          { status: 409 },
        ),
      ),
    );

    renderTab();

    await user.click(await screen.findByRole('button', { name: 'Record payment' }));
    await user.click(screen.getByRole('button', { name: 'Confirm payment' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This payment was already recorded with different details. Refresh and try again.',
    );
  });
});
