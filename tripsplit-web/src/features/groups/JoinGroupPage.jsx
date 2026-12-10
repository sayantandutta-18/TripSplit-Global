import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useJoinGroupMutation } from './queries.js';
import { joinGroupSchema } from './schemas.js';

export function JoinGroupPage() {
  const { inviteCode: paramInviteCode } = useParams();
  const navigate = useNavigate();
  const joinGroupMutation = useJoinGroupMutation();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(joinGroupSchema),
    defaultValues: {
      inviteCode: paramInviteCode ?? '',
      displayName: '',
    },
  });

  async function onSubmit(values) {
    setServerError('');
    try {
      const data = await joinGroupMutation.mutateAsync(values);
      const groupId = data.group._id ?? data.group.id;
      navigate(`/groups/${groupId}`, { replace: true });
    } catch (err) {
      const code = err?.response?.data?.error?.code;
      if (code === 'NOT_FOUND') {
        setServerError('This invite link is not valid.');
        return;
      }
      const message = err?.response?.data?.error?.message;
      setServerError(
        typeof message === 'string' && message.trim()
          ? message
          : 'Unable to join trip. Please try again.',
      );
    }
  }

  return (
    <div className="mx-auto max-w-md rounded border bg-white p-6">
      <h1 className="mb-4 text-2xl font-semibold">Join trip</h1>

      {serverError ? (
        <div role="alert" className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {serverError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div>
          <label htmlFor="join-invite-code" className="mb-1 block text-sm font-medium">
            Invite code
          </label>
          <input
            id="join-invite-code"
            type="text"
            maxLength={10}
            aria-invalid={Boolean(errors.inviteCode)}
            aria-describedby={errors.inviteCode ? 'join-invite-code-error' : undefined}
            {...register('inviteCode')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.inviteCode ? (
            <p id="join-invite-code-error" className="mt-1 text-sm text-red-600">
              {errors.inviteCode.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="join-display-name" className="mb-1 block text-sm font-medium">
            Your display name
          </label>
          <input
            id="join-display-name"
            type="text"
            aria-invalid={Boolean(errors.displayName)}
            aria-describedby={errors.displayName ? 'join-display-name-error' : undefined}
            {...register('displayName')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.displayName ? (
            <p id="join-display-name-error" className="mt-1 text-sm text-red-600">
              {errors.displayName.message}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
          >
            {isSubmitting ? 'Joining...' : 'Join trip'}
          </button>
          <Link to="/" className="text-sm text-slate-600 underline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
