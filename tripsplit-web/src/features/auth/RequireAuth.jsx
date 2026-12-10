import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore.js';

export function RequireAuth({ children, isBootstrapping = false }) {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  if (isBootstrapping) {
    return (
      <div role="status" className="p-6 text-sm text-slate-600">
        Loading...
      </div>
    );
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
