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

function renderWithExpensesTab() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ExpensesTab groupId="g1" baseCurrency="USD" members={MEMBERS} />
    </QueryClientProvider>,
  );
}

describe('AddExpenseForm', () => {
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

  it('blocks empty description client-side without calling POST', async () => {
    const user = userEvent.setup();
    let postCalled = false;

    server.use(
      http.get(`${API}/groups/g1/expenses`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
      http.post(`${API}/groups/g1/expenses`, () => {
        postCalled = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    renderWithExpensesTab();
    await user.click(await screen.findByRole('button', { name: 'Add expense' }));
    await user.type(screen.getByLabelText('Amount'), '20.00');
    await user.click(screen.getByRole('button', { name: 'Save expense' }));

    expect(await screen.findByText('Description is required')).toBeInTheDocument();
    expect(postCalled).toBe(false);
  });

  it('blocks exact split mismatch and percent 99.99 without calling POST', async () => {
    const user = userEvent.setup();
    let postCalled = false;

    server.use(
      http.get(`${API}/groups/g1/expenses`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
      http.post(`${API}/groups/g1/expenses`, () => {
        postCalled = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    renderWithExpensesTab();
    await user.click(await screen.findByRole('button', { name: 'Add expense' }));
    await user.type(screen.getByLabelText('Description'), 'Dinner');
    await user.type(screen.getByLabelText('Amount'), '50.00');
    await user.selectOptions(screen.getByLabelText('Split type'), 'exact');
    await user.type(screen.getByLabelText('Alice amount'), '20.00');
    await user.type(screen.getByLabelText('Bob amount'), '25.00');
    await user.click(screen.getByRole('button', { name: 'Save expense' }));

    expect(
      await screen.findAllByText('Exact split amounts must equal the total amount'),
    ).not.toHaveLength(0);
    expect(postCalled).toBe(false);

    await user.selectOptions(screen.getByLabelText('Split type'), 'percent');
    await user.clear(screen.getByLabelText('Alice percent'));
    await user.type(screen.getByLabelText('Alice percent'), '50.00');
    await user.clear(screen.getByLabelText('Bob percent'));
    await user.type(screen.getByLabelText('Bob percent'), '49.99');
    await user.click(screen.getByRole('button', { name: 'Save expense' }));

    expect(await screen.findAllByText('Percentages must sum to 100.00%')).not.toHaveLength(0);
    expect(postCalled).toBe(false);
  });

  it('posts valid equal split, closes form, and refreshes list', async () => {
    const user = userEvent.setup();
    const items = [];

    server.use(
      http.get(`${API}/groups/g1/expenses`, () =>
        HttpResponse.json({ items: [...items], nextCursor: null }),
      ),
      http.post(`${API}/groups/g1/expenses`, async ({ request }) => {
        const body = await request.json();
        items.unshift({
          id: 'exp-new',
          description: body.description,
          amount: body.amount,
          currency: body.currency,
          amountBaseMinor: 4000,
          paidBy: body.paidBy,
          spentOn: body.spentOn,
        });
        return HttpResponse.json({ expense: items[0] }, { status: 201 });
      }),
    );

    renderWithExpensesTab();
    await user.click(await screen.findByRole('button', { name: 'Add expense' }));
    await user.type(screen.getByLabelText('Description'), 'Museum tickets');
    await user.type(screen.getByLabelText('Amount'), '40.00');
    await user.click(screen.getByRole('button', { name: 'Save expense' }));

    expect(await screen.findByText('Museum tickets')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save expense' })).not.toBeInTheDocument();
  });

  it('shows rate preview when entering JPY expense in a USD group', async () => {
    const user = userEvent.setup();

    server.use(
      http.get(`${API}/groups/g1/expenses`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
      http.get(`${API}/currencies/rate`, () =>
        HttpResponse.json({
          from: 'JPY',
          to: 'USD',
          rateDate: '2026-01-10',
          rate: '0.0065',
          provider: 'frankfurter',
          stale: true,
        }),
      ),
    );

    renderWithExpensesTab();
    await user.click(await screen.findByRole('button', { name: 'Add expense' }));
    const currencyInput = screen.getByLabelText('Currency');
    await user.clear(currencyInput);
    await user.type(currencyInput, 'JPY');

    expect(await screen.findByText(/1 JPY = 0\.0065 USD/)).toBeInTheDocument();
    expect(screen.getByText(/Rate is estimated \(stale\)/)).toBeInTheDocument();
  });
});
