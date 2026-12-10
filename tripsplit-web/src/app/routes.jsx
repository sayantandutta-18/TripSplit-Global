import { Route, Routes } from 'react-router-dom';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { RegisterPage } from '../features/auth/RegisterPage.jsx';
import { RequireAuth } from '../features/auth/RequireAuth.jsx';
import { AppShell } from '../features/auth/AppShell.jsx';

function ProtectedPlaceholder({ label }) {
  return (
    <RequireAuth>
      <AppShell>
        <div>{label} — coming soon</div>
      </AppShell>
    </RequireAuth>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/" element={<ProtectedPlaceholder label="Dashboard (/)" />} />
      <Route path="/groups/new" element={<ProtectedPlaceholder label="New Group (/groups/new)" />} />
      <Route
        path="/groups/:groupId"
        element={<ProtectedPlaceholder label="Group Detail (/groups/:groupId)" />}
      />
      <Route
        path="/groups/join/:inviteCode"
        element={<ProtectedPlaceholder label="Join Group (/groups/join/:inviteCode)" />}
      />
      <Route path="*" element={<div className="p-6">404 Not Found</div>} />
    </Routes>
  );
}
