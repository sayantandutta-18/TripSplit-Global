import { useMemo } from 'react';
import { formatMinor } from '../expenses/splitPreview.js';
import { useSettlementsQuery } from './queries.js';

export function SettlementsList({ groupId, baseCurrency, members = [] }) {
  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useSettlementsQuery(groupId);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [String(m.userId), m.displayName || 'Member'])),
    [members],
  );

  const settlements = useMemo(
    () => data?.pages?.flatMap((page) => page.items ?? []) ?? [],
    [data],
  );

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Recorded payments</h2>

      {isLoading ? (
        <div role="status" className="text-sm text-slate-600">
          Loading...
        </div>
      ) : null}

      {isError ? (
        <div role="alert" className="space-y-2 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          <p>Could not load recorded payments. Try again.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded border border-red-400 bg-white px-3 py-1.5 text-red-700"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!isLoading && !isError && settlements.length === 0 ? (
        <div className="rounded border bg-white p-4 text-sm text-slate-600">
          No payments recorded yet
        </div>
      ) : null}

      {!isLoading && !isError && settlements.length > 0 ? (
        <ul className="space-y-2">
          {settlements.map((s) => {
            const fromName = memberNameById.get(String(s.fromUserId)) ?? 'Member';
            const toName = memberNameById.get(String(s.toUserId)) ?? 'Member';
            const formatted = formatMinor(s.amountBaseMinor, baseCurrency);

            return (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border bg-white p-4 text-sm"
              >
                <div>
                  <div className="font-medium text-slate-900">
                    {fromName} -&gt; {toName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {s.spentOn}
                    {s.note ? ` · ${s.note}` : ''}
                  </div>
                </div>
                <div className="font-medium text-slate-900">
                  {formatted} {baseCurrency}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {hasNextPage ? (
        <div>
          <button
            type="button"
            disabled={isFetchingNextPage}
            onClick={() => fetchNextPage()}
            className="rounded border bg-white px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
          >
            {isFetchingNextPage ? 'Loading...' : 'Load more'}
          </button>
        </div>
      ) : null}
    </section>
  );
}
