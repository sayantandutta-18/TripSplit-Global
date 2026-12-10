import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore.js';

export function RequireAuth({ children }) {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  // Session restore is not implemented in this step; treat idle as anonymous.
  if (status !== 'authenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
