import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { ExpensesTab } = await import('../src/features/expenses/ExpensesTab.jsx');

const API = 'http://localhost:4000/api';
const server = setupServer();

const MEMBERS = [
  { userId: '000000000000000000000001', displayName: 'Alice' },
  { userId: '000000000000000000000002', displayName: 'Bob' },
];

function renderExpensesTab(members = MEMBERS) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ExpensesTab groupId="g1" baseCurrency="USD" members={members} />
    </QueryClientProvider>,
  );
}

describe('ExpensesTab', () => {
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

  it('renders expenses with amounts, Member fallback, and Load more pagination', async () => {
    const user = userEvent.setup();

    server.use(
      http.get(`${API}/groups/g1/expenses`, ({ request }) => {
        const url = new URL(request.url);
        const cursor = url.searchParams.get('cursor');
        if (!cursor) {
          return HttpResponse.json({
            items: [
              {
                id: 'e1',
                description: 'Hotel',
                amount: '100.00',
                currency: 'USD',
                amountBaseMinor: 10000,
                paidBy: '000000000000000000000001',
                spentOn: '2026-01-10',
              },
              {
                id: 'e2',
                description: 'Taxi',
                amount: '20.00',
                currency: 'USD',
                amountBaseMinor: 2000,
                paidBy: '000000000000000000000099',
                spentOn: '2026-01-09',
              },
            ],
            nextCursor: 'cursor-2',
          });
        }
        return HttpResponse.json({
          items: [
            {
              id: 'e3',
              description: 'Coffee',
              amount: '5.50',
              currency: 'USD',
              amountBaseMinor: 550,
              paidBy: '000000000000000000000002',
              spentOn: '2026-01-08',
            },
          ],
          nextCursor: null,
        });
      }),
    );

    renderExpensesTab();

    expect(await screen.findByText('Hotel')).toBeInTheDocument();
    expect(screen.getByText(/Paid by Alice/)).toBeInTheDocument();
    expect(screen.getByText(/Paid by Member/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('shows empty state when there are no expenses', async () => {
    server.use(
      http.get(`${API}/groups/g1/expenses`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
    );

    renderExpensesTab();

    expect(await screen.findByText('No expenses yet')).toBeInTheDocument();
  });
});
