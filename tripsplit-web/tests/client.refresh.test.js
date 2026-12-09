import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { apiClient } = await import('../src/api/client.js');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

describe('apiClient 401 refresh-once interceptor', () => {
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

  it('refreshes token once on 401 and retries with the new token', async () => {
    useAuthStore.getState().setSession({
      user: { id: 'u1' },
      accessToken: 'expired-token',
    });

    const seenAuthHeaders = [];
    let refreshCalls = 0;

    server.use(
      http.get(`${API}/groups`, ({ request }) => {
        const auth = request.headers.get('authorization');
        seenAuthHeaders.push(auth);
        if (auth === 'Bearer new') {
          return HttpResponse.json({ items: [{ id: 'g1' }] });
        }
        return HttpResponse.json({ error: { code: 'TOKEN_EXPIRED' } }, { status: 401 });
      }),
      http.post(`${API}/auth/refresh`, () => {
        refreshCalls += 1;
        return HttpResponse.json({ accessToken: 'new' });
      }),
    );

    const res = await apiClient.get('/groups');
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ items: [{ id: 'g1' }] });
    expect(refreshCalls).toBe(1);
    expect(seenAuthHeaders).toEqual(['Bearer expired-token', 'Bearer new']);
    expect(useAuthStore.getState().accessToken).toBe('new');
  });

  it('shares a single /auth/refresh call across concurrent 401 requests', async () => {
    useAuthStore.getState().setSession({
      user: { id: 'u1' },
      accessToken: 'expired-token',
    });

    let refreshCalls = 0;

    server.use(
      http.get(`${API}/groups`, ({ request }) => {
        if (request.headers.get('authorization') === 'Bearer new') {
          return HttpResponse.json({ ok: true });
        }
        return HttpResponse.json({ error: { code: 'TOKEN_EXPIRED' } }, { status: 401 });
      }),
      http.post(`${API}/auth/refresh`, async () => {
        refreshCalls += 1;
        return HttpResponse.json({ accessToken: 'new' });
      }),
    );

    const [r1, r2] = await Promise.all([apiClient.get('/groups'), apiClient.get('/groups')]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(refreshCalls).toBe(1);
  });
});
