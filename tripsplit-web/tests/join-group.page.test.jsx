import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { JoinGroupPage } = await import('../src/features/groups/JoinGroupPage.jsx');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderJoinGroup(initialPath = '/groups/join/AbCdEf1234') {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/groups/join" element={<JoinGroupPage />} />
          <Route path="/groups/join/:inviteCode" element={<JoinGroupPage />} />
          <Route path="/groups/:groupId" element={<div>Group Detail Page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('JoinGroupPage', () => {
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

  it('prefills invite code from URL, joins, and navigates to /groups/:id', async () => {
    const user = userEvent.setup();
    let sentBody = null;

    server.use(
      http.post(`${API}/groups/join`, async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json(
          { group: { _id: 'grp999', name: 'Alps Trip' }, membership: { role: 'member' } },
          { status: 201 },
        );
      }),
    );

    renderJoinGroup('/groups/join/AbCdEf1234');

    expect(screen.getByLabelText('Invite code')).toHaveValue('AbCdEf1234');

    await user.type(screen.getByLabelText('Your display name'), 'Bob');
    await user.click(screen.getByRole('button', { name: 'Join trip' }));

    expect(await screen.findByText('Group Detail Page')).toBeInTheDocument();
    expect(sentBody).toEqual({ inviteCode: 'AbCdEf1234', displayName: 'Bob' });
  });

  it('shows "This invite link is not valid." when server returns 404 NOT_FOUND', async () => {
    const user = userEvent.setup();

    server.use(
      http.post(`${API}/groups/join`, () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'Group not found' } },
          { status: 404 },
        ),
      ),
    );

    renderJoinGroup('/groups/join/AbCdEf1234');
    await user.type(screen.getByLabelText('Your display name'), 'Bob');
    await user.click(screen.getByRole('button', { name: 'Join trip' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This invite link is not valid.');
  });
});
