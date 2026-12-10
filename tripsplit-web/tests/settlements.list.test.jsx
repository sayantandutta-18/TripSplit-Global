import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { SettlementsList } = await import('../src/features/settlements/SettlementsList.jsx');

const API = 'http://localhost:4000/api';
const server = setupServer();

const MEMBERS = [
  { userId: 'u1', displayName: 'Alice' },
  { userId: 'u2', displayName: 'Bob' },
];

function renderSettlementsList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <SettlementsList groupId="g1" baseCurrency="USD" members={MEMBERS} />
    </QueryClientProvider>,
  );
}

describe('SettlementsList', () => {
  beforeAll(() => {
    server.listen({ onUnhandledRequest: 'error' });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
    vi.unstubAllEnvs();
  });

  it('renders recorded payments and Load more pagination', async () => {
    const user = userEvent.setup();

    server.use(
      http.get(`${API}/groups/g1/settlements`, ({ request }) => {
        const url = new URL(request.url);
        const cursor = url.searchParams.get('cursor');
        if (!cursor) {
          return HttpResponse.json({
            items: [
              {
                id: 's1',
                fromUserId: 'u2',
                toUserId: 'u1',
                amountBaseMinor: 5000,
                spentOn: '2026-01-11',
                note: 'Venmo',
              },
            ],
            nextCursor: 'cur-2',
          });
        }
        return HttpResponse.json({
          items: [
            {
              id: 's2',
              fromUserId: 'u1',
              toUserId: 'u2',
              amountBaseMinor: 1500,
              spentOn: '2026-01-10',
            },
          ],
          nextCursor: null,
        });
      }),
    );

    renderSettlementsList();

    expect(await screen.findByText('Bob -> Alice')).toBeInTheDocument();
    expect(screen.getByText('50.00 USD')).toBeInTheDocument();
    expect(screen.getByText(/Venmo/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('Alice -> Bob')).toBeInTheDocument();
    expect(screen.getByText('15.00 USD')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('shows empty state when no payments are recorded', async () => {
    server.use(
      http.get(`${API}/groups/g1/settlements`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
    );

    renderSettlementsList();

    expect(await screen.findByText('No payments recorded yet')).toBeInTheDocument();
  });
});
