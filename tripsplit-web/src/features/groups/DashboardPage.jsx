import { Link } from 'react-router-dom';
import { useGroupsQuery } from './queries.js';

export function DashboardPage() {
  const { data, isLoading, isError, refetch } = useGroupsQuery();
  const items = data?.items ?? [];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">My trips</h1>
        <div className="flex gap-3">
          <Link to="/groups/new" className="rounded bg-slate-900 px-3 py-2 text-sm text-white">
            Create trip
          </Link>
          <Link to="/groups/join" className="rounded border px-3 py-2 text-sm hover:bg-slate-100">
            Join trip
          </Link>
        </div>
      </div>

      {isLoading ? (
        <div role="status" className="text-sm text-slate-600">
          Loading...
        </div>
      ) : null}

      {isError ? (
        <div role="alert" className="space-y-3 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          <p>Could not load your trips. Try again.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded border border-red-400 bg-white px-3 py-1.5 text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!isLoading && !isError && items.length === 0 ? (
        <div className="rounded border bg-white p-6 text-center">
          <p className="mb-4 text-slate-600">No trips yet</p>
          <div className="flex justify-center gap-3">
            <Link to="/groups/new" className="rounded bg-slate-900 px-4 py-2 text-sm text-white">
              New trip
            </Link>
            <Link to="/groups/join" className="rounded border px-4 py-2 text-sm hover:bg-slate-100">
              Join with invite
            </Link>
          </div>
        </div>
      ) : null}

      {!isLoading && !isError && items.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((group) => {
            const groupId = group._id ?? group.id;
            return (
              <li key={groupId} className="rounded border bg-white p-4">
                <Link to={`/groups/${groupId}`} className="block space-y-1 hover:underline">
                  <div className="font-medium text-slate-900">{group.name}</div>
                  <div className="text-xs text-slate-500">{group.baseCurrency}</div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
