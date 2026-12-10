import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore.js';
import {
  useLeaveGroupMutation,
  useMembersQuery,
  useRemoveMemberMutation,
  useTransferOwnershipMutation,
} from './queries.js';

export function MembersTab({ groupId, membershipRole }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const currentUserId = String(user?._id ?? user?.id ?? '');

  const membersQuery = useMembersQuery(groupId);
  const removeMutation = useRemoveMemberMutation(groupId);
  const leaveMutation = useLeaveGroupMutation(groupId);
  const transferMutation = useTransferOwnershipMutation(groupId);

  const [pendingAction, setPendingAction] = useState(null); // { type: 'remove'|'transfer'|'leave', userId? }
  const [errorMessage, setErrorMessage] = useState('');

  if (membersQuery.isLoading) {
    return (
      <div role="status" className="text-sm text-slate-600">
        Loading...
      </div>
    );
  }

  if (membersQuery.isError) {
    return (
      <div role="alert" className="space-y-2 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
        <p>Could not load members. Try again.</p>
        <button
          type="button"
          onClick={() => membersQuery.refetch()}
          className="rounded border border-red-400 bg-white px-3 py-1.5 text-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const members = membersQuery.data?.items ?? [];
  const currentMember = members.find((m) => String(m.userId) === currentUserId);
  const isOwner = membershipRole === 'owner' || currentMember?.role === 'owner';

  async function handleConfirmRemove(targetUserId) {
    setErrorMessage('');
    try {
      await removeMutation.mutateAsync(targetUserId);
      setPendingAction(null);
    } catch (err) {
      const msg = err?.response?.data?.error?.message;
      setErrorMessage(typeof msg === 'string' && msg.trim() ? msg : 'Unable to remove member.');
    }
  }

  async function handleConfirmTransfer(targetUserId) {
    setErrorMessage('');
    try {
      await transferMutation.mutateAsync(targetUserId);
      setPendingAction(null);
    } catch (err) {
      const msg = err?.response?.data?.error?.message;
      setErrorMessage(
        typeof msg === 'string' && msg.trim() ? msg : 'Unable to transfer ownership.',
      );
    }
  }

  async function handleConfirmLeave() {
    setErrorMessage('');
    try {
      await leaveMutation.mutateAsync();
      setPendingAction(null);
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err?.response?.data?.error?.message;
      setErrorMessage(typeof msg === 'string' && msg.trim() ? msg : 'Unable to leave trip.');
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Members</h2>

      {errorMessage ? (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      <ul className="space-y-2">
        {members.map((m) => {
          const uid = String(m.userId);
          const isSelf = Boolean(currentUserId) && uid === currentUserId;
          const roleLabel = m.role === 'owner' ? 'Owner' : 'Member';
          const joinedLabel = m.joinedAt ? new Date(m.joinedAt).toLocaleDateString() : '';
          const confirmingRemove =
            pendingAction?.type === 'remove' && pendingAction.userId === uid;
          const confirmingTransfer =
            pendingAction?.type === 'transfer' && pendingAction.userId === uid;

          return (
            <li
              key={uid}
              className="flex flex-wrap items-center justify-between gap-3 rounded border bg-white p-4 text-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-900">{m.displayName || 'Member'}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                    {roleLabel}
                  </span>
                </div>
                {joinedLabel ? (
                  <div className="text-xs text-slate-500">Joined {joinedLabel}</div>
                ) : null}
              </div>

              {isOwner && !isSelf ? (
                <div className="flex flex-wrap items-center gap-2">
                  {confirmingTransfer ? (
                    <>
                      <button
                        type="button"
                        disabled={transferMutation.isPending}
                        onClick={() => handleConfirmTransfer(uid)}
                        className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAction(null)}
                        className="rounded border px-2.5 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: 'transfer', userId: uid })}
                      className="rounded border px-2.5 py-1 text-xs hover:bg-slate-50"
                    >
                      Transfer ownership
                    </button>
                  )}

                  {confirmingRemove ? (
                    <>
                      <button
                        type="button"
                        disabled={removeMutation.isPending}
                        onClick={() => handleConfirmRemove(uid)}
                        className="rounded bg-red-600 px-2.5 py-1 text-xs text-white"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAction(null)}
                        className="rounded border px-2.5 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: 'remove', userId: uid })}
                      className="rounded border border-red-300 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="rounded border bg-white p-4">
        {isOwner ? (
          <div className="space-y-1">
            <button
              type="button"
              disabled
              className="rounded border px-3 py-1.5 text-sm text-slate-400 disabled:cursor-not-allowed"
            >
              Leave group
            </button>
            <p className="text-xs text-slate-500">Transfer ownership before leaving</p>
          </div>
        ) : pendingAction?.type === 'leave' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={leaveMutation.isPending}
              onClick={handleConfirmLeave}
              className="rounded bg-red-600 px-3 py-1.5 text-sm text-white"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="rounded border px-3 py-1.5 text-sm"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setPendingAction({ type: 'leave' })}
            className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
          >
            Leave group
          </button>
        )}
      </div>
    </section>
  );
}
