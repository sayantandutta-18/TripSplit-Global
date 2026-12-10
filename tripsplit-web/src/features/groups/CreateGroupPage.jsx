import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import { useCreateGroupMutation } from './queries.js';
import { createGroupSchema } from './schemas.js';

export function CreateGroupPage() {
  const navigate = useNavigate();
  const createGroupMutation = useCreateGroupMutation();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createGroupSchema),
    defaultValues: {
      name: '',
      description: '',
      baseCurrency: 'USD',
      startDate: '',
      endDate: '',
    },
  });

  async function onSubmit(values) {
    setServerError('');
    const payload = {
      name: values.name,
      baseCurrency: values.baseCurrency.toUpperCase(),
      ...(values.description ? { description: values.description } : {}),
      ...(values.startDate ? { startDate: values.startDate } : {}),
      ...(values.endDate ? { endDate: values.endDate } : {}),
    };

    try {
      const data = await createGroupMutation.mutateAsync(payload);
      const newId = data.group._id ?? data.group.id;
      navigate(`/groups/${newId}`, { replace: true });
    } catch (err) {
      const message = err?.response?.data?.error?.message;
      setServerError(
        typeof message === 'string' && message.trim()
          ? message
          : 'Unable to create trip. Please try again.',
      );
    }
  }

  return (
    <div className="mx-auto max-w-lg rounded border bg-white p-6">
      <h1 className="mb-4 text-2xl font-semibold">Create trip</h1>

      {serverError ? (
        <div role="alert" className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {serverError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div>
          <label htmlFor="group-name" className="mb-1 block text-sm font-medium">
            Trip name
          </label>
          <input
            id="group-name"
            type="text"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'group-name-error' : undefined}
            {...register('name')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.name ? (
            <p id="group-name-error" className="mt-1 text-sm text-red-600">
              {errors.name.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="group-description" className="mb-1 block text-sm font-medium">
            Description
          </label>
          <textarea
            id="group-description"
            rows={3}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? 'group-description-error' : undefined}
            {...register('description')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.description ? (
            <p id="group-description-error" className="mt-1 text-sm text-red-600">
              {errors.description.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="group-currency" className="mb-1 block text-sm font-medium">
            Base currency
          </label>
          <input
            id="group-currency"
            type="text"
            maxLength={3}
            aria-invalid={Boolean(errors.baseCurrency)}
            aria-describedby={errors.baseCurrency ? 'group-currency-error' : undefined}
            {...register('baseCurrency')}
            className="w-full rounded border px-3 py-2 uppercase"
          />
          {errors.baseCurrency ? (
            <p id="group-currency-error" className="mt-1 text-sm text-red-600">
              {errors.baseCurrency.message}
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="group-start-date" className="mb-1 block text-sm font-medium">
              Start date
            </label>
            <input
              id="group-start-date"
              type="date"
              aria-invalid={Boolean(errors.startDate)}
              aria-describedby={errors.startDate ? 'group-start-date-error' : undefined}
              {...register('startDate')}
              className="w-full rounded border px-3 py-2"
            />
            {errors.startDate ? (
              <p id="group-start-date-error" className="mt-1 text-sm text-red-600">
                {errors.startDate.message}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="group-end-date" className="mb-1 block text-sm font-medium">
              End date
            </label>
            <input
              id="group-end-date"
              type="date"
              aria-invalid={Boolean(errors.endDate)}
              aria-describedby={errors.endDate ? 'group-end-date-error' : undefined}
              {...register('endDate')}
              className="w-full rounded border px-3 py-2"
            />
            {errors.endDate ? (
              <p id="group-end-date-error" className="mt-1 text-sm text-red-600">
                {errors.endDate.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
          >
            {isSubmitting ? 'Creating...' : 'Create trip'}
          </button>
          <Link to="/" className="text-sm text-slate-600 underline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
