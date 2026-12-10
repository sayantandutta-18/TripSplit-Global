import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { DeleteGroupSection } = await import('../src/features/groups/DeleteGroupSection.jsx');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderDeleteSection(isOwner = true) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/groups/g1']}>
        <Routes>
          <Route
            path="/groups/:groupId"
            element={<DeleteGroupSection groupId="g1" isOwner={isOwner} />}
          />
          <Route path="/" element={<div>Dashboard Home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DeleteGroupSection', () => {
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

  it('owner sees Delete trip, Confirm calls DELETE /groups/:groupId and navigates to /', async () => {
    const user = userEvent.setup();
    let deleteCalled = false;

    server.use(
      http.delete(`${API}/groups/g1`, () => {
        deleteCalled = true;
        return HttpResponse.json({ deleted: true });
      }),
    );

    renderDeleteSection(true);

    await user.click(screen.getByRole('button', { name: 'Delete trip' }));
    expect(deleteCalled).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
    expect(deleteCalled).toBe(true);
  });

  it('non-owner does not see Delete trip', () => {
    renderDeleteSection(false);

    expect(screen.queryByRole('button', { name: 'Delete trip' })).not.toBeInTheDocument();
  });
});
