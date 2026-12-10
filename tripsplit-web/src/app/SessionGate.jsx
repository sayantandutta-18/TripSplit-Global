import { useSessionBootstrap } from '../features/auth/useSessionBootstrap.js';

export function SessionGate({ children }) {
  const { isBootstrapping } = useSessionBootstrap();

  if (isBootstrapping) {
    return (
      <div role="status" className="p-6 text-sm text-slate-600">
        Loading...
      </div>
    );
  }

  return children;
}
