import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { LoginPage } = await import('../src/features/auth/LoginPage.jsx');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div>Dashboard Home</div>} />
        <Route path="/register" element={<div>Register Route</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LoginPage', () => {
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

  it('shows validation errors on empty submit and does not call API', async () => {
    const user = userEvent.setup();
    let apiCalled = false;
    server.use(
      http.post(`${API}/auth/login`, () => {
        apiCalled = true;
        return HttpResponse.json({});
      }),
    );

    renderLogin();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter a valid email')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(apiCalled).toBe(false);
  });

  it('submits valid credentials, stores session, and navigates to /', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json({
          accessToken: 'acc-token-1',
          user: { _id: 'u1', name: 'Alice', email: 'alice@example.com' },
        }),
      ),
    );

    renderLogin();
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.accessToken).toBe('acc-token-1');
    expect(state.user.email).toBe('alice@example.com');
  });

  it('shows server error message on 401 INVALID_CREDENTIALS', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(
          { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
          { status: 401 },
        ),
      ),
    );

    renderLogin();
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'WrongPass1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('disables submit button and shows Signing in... while request is in flight', async () => {
    const user = userEvent.setup();
    let resolveRequest;
    const pending = new Promise((resolve) => {
      resolveRequest = resolve;
    });

    server.use(
      http.post(`${API}/auth/login`, async () => {
        await pending;
        return HttpResponse.json({
          accessToken: 'acc-token-2',
          user: { _id: 'u1', name: 'Alice', email: 'alice@example.com' },
        });
      }),
    );

    renderLogin();
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: 'Signing in...' });
      expect(btn).toBeDisabled();
    });

    resolveRequest();
    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
  });
});
