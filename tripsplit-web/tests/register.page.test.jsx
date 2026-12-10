import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');

const { RegisterPage } = await import('../src/features/auth/RegisterPage.jsx');
const { useAuthStore } = await import('../src/stores/authStore.js');

const API = 'http://localhost:4000/api';
const server = setupServer();

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<div>Dashboard Home</div>} />
        <Route path="/login" element={<div>Login Route</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RegisterPage', () => {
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

  it('shows validation error for password without a digit and does not call API', async () => {
    const user = userEvent.setup();
    let apiCalled = false;
    server.use(
      http.post(`${API}/auth/register`, () => {
        apiCalled = true;
        return HttpResponse.json({});
      }),
    );

    renderRegister();
    await user.type(screen.getByLabelText('Name'), 'Alice');
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'abcdefgh');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Password must contain at least one number')).toBeInTheDocument();
    expect(apiCalled).toBe(false);
  });

  it('calls /auth/register then /auth/login and navigates to /', async () => {
    const user = userEvent.setup();
    const callOrder = [];

    server.use(
      http.post(`${API}/auth/register`, () => {
        callOrder.push('register');
        return HttpResponse.json(
          { user: { _id: 'u1', name: 'Alice', email: 'alice@example.com' } },
          { status: 201 },
        );
      }),
      http.post(`${API}/auth/login`, () => {
        callOrder.push('login');
        return HttpResponse.json({
          accessToken: 'acc-reg-1',
          user: { _id: 'u1', name: 'Alice', email: 'alice@example.com' },
        });
      }),
    );

    renderRegister();
    await user.type(screen.getByLabelText('Name'), 'Alice');
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
    expect(callOrder).toEqual(['register', 'login']);
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().accessToken).toBe('acc-reg-1');
  });

  it('shows server message on 409 EMAIL_TAKEN', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${API}/auth/register`, () =>
        HttpResponse.json(
          { error: { code: 'EMAIL_TAKEN', message: 'This email is already registered' } },
          { status: 409 },
        ),
      ),
    );

    renderRegister();
    await user.type(screen.getByLabelText('Name'), 'Alice');
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This email is already registered');
  });
});
