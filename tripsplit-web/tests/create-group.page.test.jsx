import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { CreateGroupPage } = await import('../src/features/groups/CreateGroupPage.jsx');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderCreateGroup() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/groups/new']}>
        <Routes>
          <Route path="/groups/new" element={<CreateGroupPage />} />
          <Route path="/groups/:groupId" element={<div>Group Detail Page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CreateGroupPage', () => {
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

  it('blocks empty name client-side without calling API', async () => {
    const user = userEvent.setup();
    let apiCalled = false;

    server.use(
      http.post(`${API}/groups`, () => {
        apiCalled = true;
        return HttpResponse.json({});
      }),
    );

    renderCreateGroup();
    await user.click(screen.getByRole('button', { name: 'Create trip' }));

    expect(await screen.findByText('Name must be at least 2 characters')).toBeInTheDocument();
    expect(apiCalled).toBe(false);
  });

  it('submits valid group and navigates to /groups/:id', async () => {
    const user = userEvent.setup();
    let sentBody = null;

    server.use(
      http.post(`${API}/groups`, async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json(
          { group: { _id: 'grp123', name: sentBody.name, baseCurrency: sentBody.baseCurrency } },
          { status: 201 },
        );
      }),
    );

    renderCreateGroup();
    await user.type(screen.getByLabelText('Trip name'), 'Lisbon Trip');
    const currencyInput = screen.getByLabelText('Base currency');
    await user.clear(currencyInput);
    await user.type(currencyInput, 'eur');
    await user.click(screen.getByRole('button', { name: 'Create trip' }));

    expect(await screen.findByText('Group Detail Page')).toBeInTheDocument();
    expect(sentBody).toEqual({ name: 'Lisbon Trip', baseCurrency: 'EUR' });
  });

  it('shows server 400 error message', async () => {
    const user = userEvent.setup();

    server.use(
      http.post(`${API}/groups`, () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'Invalid group input from server' } },
          { status: 400 },
        ),
      ),
    );

    renderCreateGroup();
    await user.type(screen.getByLabelText('Trip name'), 'Lisbon Trip');
    await user.click(screen.getByRole('button', { name: 'Create trip' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid group input from server');
  });
});
