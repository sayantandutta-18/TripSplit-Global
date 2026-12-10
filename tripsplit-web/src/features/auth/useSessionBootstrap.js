import { useEffect, useState } from 'react';
import { refreshAccessToken } from '../../api/client.js';
import { me } from '../../api/auth.js';
import { useAuthStore } from '../../stores/authStore.js';

let bootstrapPromise = null;
let bootstrapDone = false;

export function resetSessionBootstrap() {
  bootstrapPromise = null;
  bootstrapDone = false;
}

export function useSessionBootstrap() {
  const status = useAuthStore((s) => s.status);
  const [isBootstrapping, setIsBootstrapping] = useState(
    () => useAuthStore.getState().status === 'idle' && !bootstrapDone,
  );

  useEffect(() => {
    const currentStatus = useAuthStore.getState().status;
    if (currentStatus === 'authenticated' || currentStatus === 'anonymous' || bootstrapDone) {
      setIsBootstrapping(false);
      return undefined;
    }

    let cancelled = false;

    if (!bootstrapPromise) {
      bootstrapPromise = (async () => {
        try {
          const accessToken = await refreshAccessToken();
          useAuthStore.getState().setAccessToken(accessToken);
          const data = await me();
          useAuthStore.getState().setSession({ user: data.user, accessToken });
        } catch {
          useAuthStore.getState().clearSession();
        } finally {
          bootstrapDone = true;
          bootstrapPromise = null;
        }
      })();
    }

    bootstrapPromise.then(() => {
      if (!cancelled) {
        setIsBootstrapping(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return {
    isBootstrapping: status === 'idle' ? isBootstrapping : false,
  };
}
