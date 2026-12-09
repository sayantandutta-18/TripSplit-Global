import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useAuthStore } from '../src/stores/authStore.js';

describe('authStore', () => {
  let setItemSpy;

  beforeEach(() => {
    useAuthStore.setState({ user: null, accessToken: null, status: 'idle' });
    setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sets session and marks status authenticated without touching storage', () => {
    const user = { id: 'u1', name: 'Alice', email: 'alice@example.com' };
    useAuthStore.getState().setSession({ user, accessToken: 'token-123' });

    const state = useAuthStore.getState();
    expect(state.user).toEqual(user);
    expect(state.accessToken).toBe('token-123');
    expect(state.status).toBe('authenticated');
    expect(setItemSpy).not.toHaveBeenCalled();
  });

  it('clears session and marks status anonymous without touching storage', () => {
    useAuthStore.getState().setSession({
      user: { id: 'u1', name: 'Alice' },
      accessToken: 'token-123',
    });
    useAuthStore.getState().clearSession();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.status).toBe('anonymous');
    expect(setItemSpy).not.toHaveBeenCalled();
  });
});
