import { create } from 'zustand';

// Access token is kept strictly in memory (never localStorage, sessionStorage, or JS cookies).
// The stored user object must never include passwordHash.
export const useAuthStore = create((set) => ({
  user: null,
  accessToken: null,
  status: 'idle', // 'idle' | 'authenticated' | 'anonymous'

  setSession: ({ user, accessToken }) =>
    set({
      user,
      accessToken,
      status: 'authenticated',
    }),

  clearSession: () =>
    set({
      user: null,
      accessToken: null,
      status: 'anonymous',
    }),

  setAccessToken: (accessToken) =>
    set({
      accessToken,
    }),
}));
