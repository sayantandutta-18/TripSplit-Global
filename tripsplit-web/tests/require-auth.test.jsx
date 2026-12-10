import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { RequireAuth } from '../src/features/auth/RequireAuth.jsx';
import { useAuthStore } from '../src/stores/authStore.js';

function LoginSpy() {
  const location = useLocation();
  return (
    <div>
      Login Page (from: {location.state?.from?.pathname || 'none'})
    </div>
  );
}

describe('RequireAuth', () => {
  afterEach(() => {
    useAuthStore.setState({ user: null, accessToken: null, status: 'idle' });
  });

  it('redirects anonymous user visiting /groups/abc to /login', () => {
    useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous' });

    render(
      <MemoryRouter initialEntries={['/groups/abc']}>
        <Routes>
          <Route path="/login" element={<LoginSpy />} />
          <Route
            path="/groups/:groupId"
            element={
              <RequireAuth>
                <div>Protected Group</div>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Login Page (from: /groups/abc)')).toBeInTheDocument();
  });

  it('renders children for authenticated user', () => {
    useAuthStore.setState({
      user: { _id: 'u1', name: 'Alice' },
      accessToken: 'tok',
      status: 'authenticated',
    });

    render(
      <MemoryRouter initialEntries={['/groups/abc']}>
        <Routes>
          <Route path="/login" element={<LoginSpy />} />
          <Route
            path="/groups/:groupId"
            element={
              <RequireAuth>
                <div>Protected Group</div>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Protected Group')).toBeInTheDocument();
  });
});
