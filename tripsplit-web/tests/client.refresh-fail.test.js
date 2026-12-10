import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { apiClient } = await import('../src/api/client.js');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

describe('apiClient 401 refresh failure', () => {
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

  it('clears session (status anonymous) and rejects original request when refresh returns 401', async () => {
    useAuthStore.getState().setSession({
      user: { id: 'u1' },
      accessToken: 'expired-token',
    });

    server.use(
      http.get(`${API}/groups`, () =>
        HttpResponse.json({ error: { code: 'TOKEN_EXPIRED' } }, { status: 401 }),
      ),
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json({ error: { code: 'REFRESH_INVALID' } }, { status: 401 }),
      ),
    );

    await expect(apiClient.get('/groups')).rejects.toThrow();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.status).toBe('anonymous');
  });
});
