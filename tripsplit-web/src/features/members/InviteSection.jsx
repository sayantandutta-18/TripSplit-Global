import { useEffect, useState } from 'react';
import { useRegenerateInviteMutation } from './queries.js';

export function InviteSection({ groupId, inviteCode: initialInviteCode, isOwner }) {
  const [inviteCode, setInviteCode] = useState(initialInviteCode ?? '');
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const regenerateMutation = useRegenerateInviteMutation(groupId);

  useEffect(() => {
    if (initialInviteCode) {
      setInviteCode(initialInviteCode);
    }
  }, [initialInviteCode]);

  if (!isOwner) {
    return null;
  }

  const inviteLink = `${window.location.origin}/groups/join/${inviteCode}`;

  async function handleCopy() {
    setCopyStatus('');
    if (!navigator?.clipboard?.writeText) {
      setCopyStatus('Copy not supported in this browser');
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Copy not supported in this browser');
    }
  }

  async function handleConfirmRegenerate() {
    setErrorMessage('');
    try {
      const data = await regenerateMutation.mutateAsync();
      setInviteCode(data.inviteCode);
      setConfirmRegen(false);
    } catch (err) {
      const msg = err?.response?.data?.error?.message;
      setErrorMessage(
        typeof msg === 'string' && msg.trim() ? msg : 'Unable to regenerate invite code.',
      );
    }
  }

  return (
    <section className="space-y-3 rounded border bg-white p-4">
      <h3 className="text-base font-semibold">Invite link</h3>

      {errorMessage ? (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      <p className="break-all rounded bg-slate-50 p-2 font-mono text-xs text-slate-800">
        {inviteLink}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleCopy}
          className="rounded border px-3 py-1.5 text-sm hover:bg-slate-50"
        >
          Copy invite link
        </button>

        {confirmRegen ? (
          <>
            <button
              type="button"
              disabled={regenerateMutation.isPending}
              onClick={handleConfirmRegenerate}
              className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmRegen(false)}
              className="rounded border px-3 py-1.5 text-sm"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmRegen(true)}
            className="rounded border px-3 py-1.5 text-sm hover:bg-slate-50"
          >
            Regenerate invite code
          </button>
        )}

        {copyStatus ? (
          <span role="status" className="text-xs text-slate-600">
            {copyStatus}
          </span>
        ) : null}
      </div>
    </section>
  );
}
