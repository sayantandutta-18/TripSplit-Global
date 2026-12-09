import { Route, Routes } from 'react-router-dom';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<div>Login</div>} />
      <Route path="/register" element={<div>Register</div>} />
      <Route path="/" element={<div>Dashboard</div>} />
      <Route path="/groups/new" element={<div>New Group</div>} />
      <Route path="/groups/:groupId" element={<div>Group Detail</div>} />
      <Route path="/groups/join/:inviteCode" element={<div>Join Group</div>} />
      <Route path="*" element={<div>404 Not Found</div>} />
    </Routes>
  );
}
