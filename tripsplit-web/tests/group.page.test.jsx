import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { GroupPage } = await import('../src/features/groups/GroupPage.jsx');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderGroupPage(groupId = 'g1') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/groups/${groupId}`]}>
        <Routes>
          <Route path="/groups/:groupId" element={<GroupPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('GroupPage', () => {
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

  it('loads group heading, defaults to Expenses tab, and switches tabs', async () => {
    const user = userEvent.setup();

    server.use(
      http.get(`${API}/groups/g1`, () =>
        HttpResponse.json({
          group: { _id: 'g1', name: 'Kyoto Trip', baseCurrency: 'JPY' },
          membership: { role: 'owner', displayName: 'Alice' },
        }),
      ),
      http.get(`${API}/groups/g1/members`, () =>
        HttpResponse.json({
          items: [{ userId: '000000000000000000000001', displayName: 'Alice', role: 'owner' }],
          nextCursor: null,
        }),
      ),
      http.get(`${API}/groups/g1/expenses`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
      http.get(`${API}/groups/g1/balances`, () =>
        HttpResponse.json({ currency: 'JPY', balances: [], suggestedTransfers: [] }),
      ),
      http.get(`${API}/groups/g1/settlements/suggested`, () =>
        HttpResponse.json({ currency: 'JPY', suggestedTransfers: [] }),
      ),
      http.get(`${API}/groups/g1/settlements`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
    );

    renderGroupPage('g1');

    expect(await screen.findByRole('heading', { name: 'Kyoto Trip' })).toBeInTheDocument();
    expect(screen.getByText('JPY')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Expenses' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('No expenses yet')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Balances' }));
    expect(screen.getByRole('tab', { name: 'Balances' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Members' }));
    expect(await screen.findByRole('heading', { name: 'Members' })).toBeInTheDocument();
  });

  it('shows "This trip was not found." on 404', async () => {
    server.use(
      http.get(`${API}/groups/missing`, () =>
        HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, { status: 404 }),
      ),
    );

    renderGroupPage('missing');

    expect(await screen.findByRole('alert')).toHaveTextContent('This trip was not found.');
  });
});
