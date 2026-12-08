import { useEffect, useState } from 'react';
import axios from 'axios';

function getHealthUrl() {
  const base = import.meta.env.VITE_API_URL?.trim();
  if (!base) return null;
  const normalized = base.replace(/\/+$/, '');
  return normalized.endsWith('/api') ? `${normalized}/health` : `${normalized}/api/health`;
}

export default function HomePage() {
  const [state, setState] = useState({ loading: true, data: null, error: null });

  useEffect(() => {
    const url = getHealthUrl();
    if (!url) {
      setState({
        loading: false,
        data: null,
        error: 'VITE_API_URL is not configured.',
      });
      return;
    }

    let cancelled = false;
    axios
      .get(url)
      .then((res) => {
        if (!cancelled) {
          setState({ loading: false, data: res.data, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setState({
            loading: false,
            data: null,
            error: err.message || 'Failed to reach API',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">TripSplit Global</h1>
        <p className="mt-1 text-sm text-slate-600">
          Multi-currency group expense tracker for international trips.
        </p>

        <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            API Health Status
          </h2>

          {state.loading && <p className="mt-2 text-sm text-slate-600">Checking API...</p>}

          {!state.loading && state.error && (
            <p className="mt-2 text-sm font-medium text-red-600">Error: {state.error}</p>
          )}

          {!state.loading && state.data && (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold text-emerald-600">{state.data.status}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Uptime</dt>
                <dd className="font-mono text-slate-800">
                  {Number(state.data.uptime).toFixed(2)}s
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Time</dt>
                <dd className="font-mono text-slate-800">{state.data.time}</dd>
              </div>
            </dl>
          )}
        </div>
      </section>
    </main>
  );
}
