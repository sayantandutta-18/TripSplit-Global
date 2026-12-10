import { Route, Routes } from 'react-router-dom';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { RegisterPage } from '../features/auth/RegisterPage.jsx';
import { RequireAuth } from '../features/auth/RequireAuth.jsx';
import { AppShell } from '../features/auth/AppShell.jsx';
import { DashboardPage } from '../features/groups/DashboardPage.jsx';
import { CreateGroupPage } from '../features/groups/CreateGroupPage.jsx';
import { JoinGroupPage } from '../features/groups/JoinGroupPage.jsx';
import { GroupPage } from '../features/groups/GroupPage.jsx';

function ProtectedRoute({ children }) {
  return (
    <RequireAuth>
      <AppShell>{children}</AppShell>
    </RequireAuth>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/groups/new"
        element={
          <ProtectedRoute>
            <CreateGroupPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/groups/join"
        element={
          <ProtectedRoute>
            <JoinGroupPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/groups/join/:inviteCode"
        element={
          <ProtectedRoute>
            <JoinGroupPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/groups/:groupId"
        element={
          <ProtectedRoute>
            <GroupPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<div className="p-6">404 Not Found</div>} />
    </Routes>
  );
}
