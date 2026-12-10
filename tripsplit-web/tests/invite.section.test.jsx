import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { InviteSection } = await import('../src/features/members/InviteSection.jsx');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderInviteSection(props = {}) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <InviteSection groupId="g1" inviteCode="OLDCode123" isOwner {...props} />
    </QueryClientProvider>,
  );
}

describe('InviteSection', () => {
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

  it('shows invite link with current code and replaces it after Regenerate + Confirm', async () => {
    const user = userEvent.setup();

    server.use(
      http.post(`${API}/groups/g1/invites/regenerate`, () =>
        HttpResponse.json({ inviteCode: 'NEWCode999' }),
      ),
    );

    renderInviteSection();

    expect(screen.getByText(/\/groups\/join\/OLDCode123$/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Regenerate invite code' }));
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(screen.getByText(/\/groups\/join\/NEWCode999$/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/OLDCode123/)).not.toBeInTheDocument();
  });

  it('does not render for non-owner', () => {
    renderInviteSection({ isOwner: false });

    expect(screen.queryByText('Invite link')).not.toBeInTheDocument();
    expect(screen.queryByText(/OLDCode123/)).not.toBeInTheDocument();
  });
});
