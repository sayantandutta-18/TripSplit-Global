import { useMemo, useState } from 'react';
import { useExpensesQuery } from './queries.js';
import { formatMinor } from './splitPreview.js';
import { AddExpenseForm } from './AddExpenseForm.jsx';

export function ExpensesTab({ groupId, baseCurrency, members = [] }) {
  const [showForm, setShowForm] = useState(false);
  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useExpensesQuery(groupId);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [String(m.userId), m.displayName || 'Member'])),
    [members],
  );

  const expenses = useMemo(
    () => data?.pages?.flatMap((page) => page.items ?? []) ?? [],
    [data],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Expenses</h2>
        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="rounded bg-slate-900 px-3 py-2 text-sm text-white"
        >
          Add expense
        </button>
      </div>

      {showForm ? (
        <AddExpenseForm
          groupId={groupId}
          baseCurrency={baseCurrency}
          members={members}
          onClose={() => setShowForm(false)}
        />
      ) : null}

      {isLoading ? (
        <div role="status" className="text-sm text-slate-600">
          Loading...
        </div>
      ) : null}

      {isError ? (
        <div role="alert" className="space-y-2 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          <p>Could not load expenses. Try again.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded border border-red-400 bg-white px-3 py-1.5 text-red-700"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!isLoading && !isError && expenses.length === 0 ? (
        <div className="rounded border bg-white p-6 text-center text-sm text-slate-600">
          No expenses yet
        </div>
      ) : null}

      {!isLoading && !isError && expenses.length > 0 ? (
        <ul className="space-y-2">
          {expenses.map((expense) => {
            const id = expense._id ?? expense.id;
            const payerName = memberNameById.get(String(expense.paidBy)) ?? 'Member';
            const baseFormatted = formatMinor(expense.amountBaseMinor, baseCurrency);

            return (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border bg-white p-4"
              >
                <div>
                  <div className="font-medium text-slate-900">{expense.description}</div>
                  <div className="text-xs text-slate-500">
                    {expense.spentOn} · Paid by {payerName}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-medium text-slate-900">
                    {expense.amount} {expense.currency}
                  </div>
                  <div className="text-xs text-slate-500">
                    {baseFormatted} {baseCurrency}
                    {expense.rateStale ? (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                        Stale rate
                      </span>
                    ) : null}
                  </div>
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
    </div>
  );
}
