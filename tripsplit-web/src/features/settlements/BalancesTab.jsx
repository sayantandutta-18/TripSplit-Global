import { useMemo, useState } from 'react';
import { useAuthStore } from '../../stores/authStore.js';
import { formatMinor } from '../expenses/splitPreview.js';
import { useBalancesQuery, useSuggestedSettlementsQuery } from './queries.js';
import { RecordPaymentDialog } from './RecordPaymentDialog.jsx';

function formatAbsBalance(netBaseMinor, currency) {
  const value = BigInt(netBaseMinor);
  const absValue = value < 0n ? -value : value;
  return formatMinor(absValue, currency);
}

function balanceLabel(netBaseMinor) {
  if (netBaseMinor > 0) return 'owed to them';
  if (netBaseMinor < 0) return 'they owe';
  return 'settled';
}

export function BalancesTab({ groupId, baseCurrency, members = [], membershipRole }) {
  const user = useAuthStore((s) => s.user);
  const currentUserId = user?._id ?? user?.id ?? '';
  const isOwner = membershipRole === 'owner';

  const [selectedTransfer, setSelectedTransfer] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');

  const balancesQuery = useBalancesQuery(groupId);
  const suggestedQuery = useSuggestedSettlementsQuery(groupId);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [String(m.userId), m.displayName || 'Member'])),
    [members],
  );

  if (balancesQuery.isLoading || suggestedQuery.isLoading) {
    return (
      <div role="status" className="text-sm text-slate-600">
        Loading...
      </div>
    );
  }

  if (balancesQuery.isError || suggestedQuery.isError) {
    return (
      <div role="alert" className="space-y-3 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
        <p>Could not load balances. Try again.</p>
        <button
          type="button"
          onClick={() => {
            balancesQuery.refetch();
            suggestedQuery.refetch();
          }}
          className="rounded border border-red-400 bg-white px-3 py-1.5 text-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const currency = balancesQuery.data?.currency ?? baseCurrency;
  const balances = balancesQuery.data?.balances ?? [];
  const suggestedTransfers =
    suggestedQuery.data?.suggestedTransfers ?? balancesQuery.data?.suggestedTransfers ?? [];

  const getDisplayName = (userId, fallbackName) =>
    fallbackName || memberNameById.get(String(userId)) || 'Member';

  return (
    <div className="space-y-6">
      {statusMessage ? (
        <div
          role="status"
          className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {statusMessage}
        </div>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Balances</h2>
        {balances.length === 0 ? (
          <div className="rounded border bg-white p-4 text-sm text-slate-600">
            No balances yet
          </div>
        ) : (
          <ul className="space-y-2">
            {balances.map((b) => {
              const name = getDisplayName(b.userId, b.displayName);
              const formatted = formatAbsBalance(b.netBaseMinor, currency);
              const label = balanceLabel(b.netBaseMinor);
              return (
                <li
                  key={b.userId}
                  className="flex items-center justify-between rounded border bg-white p-4 text-sm"
                >
                  <span className="font-medium text-slate-900">{name}</span>
                  <span className="text-slate-700">
                    {formatted} {currency} · {label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Suggested payments</h2>
        {suggestedTransfers.length === 0 ? (
          <div className="rounded border bg-white p-4 text-sm text-slate-600">
            All settled up
          </div>
        ) : (
          <ul className="space-y-2">
            {suggestedTransfers.map((t) => {
              const fromName = getDisplayName(t.fromUser);
              const toName = getDisplayName(t.toUser);
              const formattedAmount = formatMinor(t.amountBaseMinor, currency);
              const canRecord =
                isOwner || (Boolean(currentUserId) && String(currentUserId) === String(t.fromUser));

              return (
                <li
                  key={`${t.fromUser}-${t.toUser}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded border bg-white p-4 text-sm"
                >
                  <span>
                    {fromName} pays {toName} {formattedAmount} {currency}
                  </span>
                  {canRecord ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusMessage('');
                        setSelectedTransfer({
                          transfer: t,
                          fromName,
                          toName,
                        });
                      }}
                      className="rounded bg-slate-900 px-3 py-1.5 text-xs text-white"
                    >
                      Record payment
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selectedTransfer ? (
        <RecordPaymentDialog
          groupId={groupId}
          baseCurrency={currency}
          transfer={selectedTransfer.transfer}
          fromName={selectedTransfer.fromName}
          toName={selectedTransfer.toName}
          onClose={() => setSelectedTransfer(null)}
          onSuccess={() => {
            setSelectedTransfer(null);
            setStatusMessage('Payment recorded');
          }}
        />
      ) : null}
    </div>
  );
}
