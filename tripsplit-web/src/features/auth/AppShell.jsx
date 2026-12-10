import { useNavigate } from 'react-router-dom';
import { logout as logoutRequest } from '../../api/auth.js';
import { useAuthStore } from '../../stores/authStore.js';

export function AppShell({ children }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);

  async function handleLogout() {
    try {
      await logoutRequest();
    } catch {
      // Ignore logout API errors and clear local session anyway.
    } finally {
      clearSession();
      navigate('/login', { replace: true });
    }
  }

  const displayLabel = user?.displayName || user?.name || user?.email || '';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b bg-white px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <span className="text-lg font-semibold">TripSplit Global</span>
          <div className="flex items-center gap-4">
            {displayLabel ? <span className="text-sm text-slate-700">{displayLabel}</span> : null}
            <button
              type="button"
              onClick={handleLogout}
              className="rounded border px-3 py-1.5 text-sm hover:bg-slate-100"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-6">{children}</main>
    </div>
  );
}
