import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDeleteGroupMutation } from '../members/queries.js';

export function DeleteGroupSection({ groupId, isOwner }) {
  const navigate = useNavigate();
  const deleteMutation = useDeleteGroupMutation(groupId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  if (!isOwner) {
    return null;
  }

  async function handleConfirmDelete() {
    setErrorMessage('');
    try {
      await deleteMutation.mutateAsync();
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err?.response?.data?.error?.message;
      setErrorMessage(typeof msg === 'string' && msg.trim() ? msg : 'Unable to delete trip.');
    }
  }

  return (
    <section className="space-y-3 rounded border border-red-200 bg-white p-4">
      <h3 className="text-base font-semibold text-red-700">Danger zone</h3>
      <p className="text-sm text-slate-600">
        Members will no longer see this trip. Expenses are kept for records.
      </p>

      {errorMessage ? (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={deleteMutation.isPending}
            onClick={handleConfirmDelete}
            className="rounded bg-red-600 px-3 py-1.5 text-sm text-white"
          >
            Confirm
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(false)}
            className="rounded border px-3 py-1.5 text-sm"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
        >
          Delete trip
        </button>
      )}
    </section>
  );
}
