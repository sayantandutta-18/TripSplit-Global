import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createExpenseSchema } from './schemas.js';
import { computeSplitPreview } from './splitPreview.js';
import { useCreateExpenseMutation, useRateQuery } from './queries.js';

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function AddExpenseForm({ groupId, baseCurrency, members = [], onClose }) {
  const createExpenseMutation = useCreateExpenseMutation(groupId);
  const [serverError, setServerError] = useState('');

  const [selectedIds, setSelectedIds] = useState(() => members.map((m) => String(m.userId)));
  const [shareValues, setShareValues] = useState({});

  const defaultPaidBy = members.length > 0 ? String(members[0].userId) : '';

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createExpenseSchema),
    defaultValues: {
      description: '',
      category: '',
      amount: '',
      currency: baseCurrency,
      paidBy: defaultPaidBy,
      spentOn: todayUtc(),
      splitType: 'equal',
      participants: members.map((m) => ({ userId: String(m.userId) })),
    },
  });

  const amount = watch('amount');
  const currency = watch('currency');
  const spentOn = watch('spentOn');
  const splitType = watch('splitType');

  const normalizedCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : '';

  const participantsPayload = useMemo(
    () =>
      selectedIds.map((userId) =>
        splitType === 'equal'
          ? { userId }
          : { userId, value: shareValues[userId] ?? '' },
      ),
    [selectedIds, shareValues, splitType],
  );

  useEffect(() => {
    setValue('participants', participantsPayload, { shouldValidate: false });
  }, [participantsPayload, setValue]);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [String(m.userId), m.displayName || 'Member'])),
    [members],
  );

  const preview = useMemo(
    () =>
      computeSplitPreview({
        amount,
        currency: normalizedCurrency,
        splitType,
        participants: participantsPayload,
      }),
    [amount, normalizedCurrency, splitType, participantsPayload],
  );

  const rateQuery = useRateQuery({
    from: normalizedCurrency,
    to: baseCurrency,
    date: spentOn,
  });

  function toggleParticipant(userId) {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  }

  async function onSubmit(values) {
    setServerError('');
    const payload = {
      description: values.description,
      ...(values.category ? { category: values.category } : {}),
      amount: values.amount,
      currency: values.currency,
      paidBy: values.paidBy,
      spentOn: values.spentOn,
      splitType: values.splitType,
      participants: values.participants.map((p) =>
        values.splitType === 'equal' ? { userId: p.userId } : { userId: p.userId, value: p.value },
      ),
    };

    try {
      await createExpenseMutation.mutateAsync(payload);
      onClose?.();
    } catch (err) {
      const message = err?.response?.data?.error?.message;
      setServerError(
        typeof message === 'string' && message.trim()
          ? message
          : 'Unable to add expense. Please try again.',
      );
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 rounded border bg-white p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-medium">Add expense</h3>
        {onClose ? (
          <button type="button" onClick={onClose} className="text-sm text-slate-600 underline">
            Cancel
          </button>
        ) : null}
      </div>

      {serverError ? (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {serverError}
        </div>
      ) : null}

      {members.length === 0 ? (
        <div role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          Members not loaded
        </div>
      ) : null}

      <div>
        <label htmlFor="expense-description" className="mb-1 block text-sm font-medium">
          Description
        </label>
        <input
          id="expense-description"
          type="text"
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? 'expense-description-error' : undefined}
          {...register('description')}
          className="w-full rounded border px-3 py-2"
        />
        {errors.description ? (
          <p id="expense-description-error" className="mt-1 text-sm text-red-600">
            {errors.description.message}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="expense-amount" className="mb-1 block text-sm font-medium">
            Amount
          </label>
          <input
            id="expense-amount"
            type="text"
            inputMode="decimal"
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={errors.amount ? 'expense-amount-error' : undefined}
            {...register('amount')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.amount ? (
            <p id="expense-amount-error" className="mt-1 text-sm text-red-600">
              {errors.amount.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="expense-currency" className="mb-1 block text-sm font-medium">
            Currency
          </label>
          <input
            id="expense-currency"
            type="text"
            maxLength={3}
            aria-invalid={Boolean(errors.currency)}
            aria-describedby={errors.currency ? 'expense-currency-error' : undefined}
            {...register('currency', {
              onBlur: (e) => {
                setValue('currency', e.target.value.trim().toUpperCase());
              },
            })}
            className="w-full rounded border px-3 py-2 uppercase"
          />
          {errors.currency ? (
            <p id="expense-currency-error" className="mt-1 text-sm text-red-600">
              {errors.currency.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="expense-spent-on" className="mb-1 block text-sm font-medium">
            Date
          </label>
          <input
            id="expense-spent-on"
            type="date"
            aria-invalid={Boolean(errors.spentOn)}
            aria-describedby={errors.spentOn ? 'expense-spent-on-error' : undefined}
            {...register('spentOn')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.spentOn ? (
            <p id="expense-spent-on-error" className="mt-1 text-sm text-red-600">
              {errors.spentOn.message}
            </p>
          ) : null}
        </div>
      </div>

      {normalizedCurrency &&
      normalizedCurrency !== baseCurrency &&
      /^[A-Z]{3}$/.test(normalizedCurrency) ? (
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          {rateQuery.isLoading ? <span>Loading exchange rate...</span> : null}
          {rateQuery.data ? (
            <div>
              <span>
                1 {normalizedCurrency} = {rateQuery.data.rate} {baseCurrency} (
                {rateQuery.data.rateDate})
              </span>
              {rateQuery.data.stale ? (
                <span className="ml-2 font-medium text-amber-700">Rate is estimated (stale)</span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="expense-paid-by" className="mb-1 block text-sm font-medium">
            Paid by
          </label>
          <select
            id="expense-paid-by"
            aria-invalid={Boolean(errors.paidBy)}
            aria-describedby={errors.paidBy ? 'expense-paid-by-error' : undefined}
            {...register('paidBy')}
            className="w-full rounded border px-3 py-2"
          >
            {members.length === 0 ? <option value="">Members not loaded</option> : null}
            {members.map((m) => (
              <option key={m.userId} value={String(m.userId)}>
                {m.displayName || 'Member'}
              </option>
            ))}
          </select>
          {errors.paidBy ? (
            <p id="expense-paid-by-error" className="mt-1 text-sm text-red-600">
              {errors.paidBy.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="expense-split-type" className="mb-1 block text-sm font-medium">
            Split type
          </label>
          <select
            id="expense-split-type"
            {...register('splitType')}
            className="w-full rounded border px-3 py-2"
          >
            <option value="equal">Equal</option>
            <option value="exact">Exact</option>
            <option value="percent">Percent</option>
          </select>
        </div>

        <div>
          <label htmlFor="expense-category" className="mb-1 block text-sm font-medium">
            Category
          </label>
          <input
            id="expense-category"
            type="text"
            aria-invalid={Boolean(errors.category)}
            aria-describedby={errors.category ? 'expense-category-error' : undefined}
            {...register('category')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.category ? (
            <p id="expense-category-error" className="mt-1 text-sm text-red-600">
              {errors.category.message}
            </p>
          ) : null}
        </div>
      </div>

      <fieldset className="space-y-2 rounded border p-3">
        <legend className="px-1 text-sm font-medium">Participants</legend>
        {members.map((m) => {
          const uid = String(m.userId);
          const checked = selectedIds.includes(uid);
          return (
            <div key={uid} className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleParticipant(uid)}
                />
                <span>{m.displayName || 'Member'}</span>
              </label>

              {splitType !== 'equal' && checked ? (
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`${m.displayName || 'Member'} ${splitType === 'percent' ? 'percent' : 'amount'}`}
                  value={shareValues[uid] ?? ''}
                  onChange={(e) =>
                    setShareValues((prev) => ({ ...prev, [uid]: e.target.value }))
                  }
                  placeholder={splitType === 'percent' ? '50.00' : '0.00'}
                  className="w-28 rounded border px-2 py-1 text-sm"
                />
              ) : null}
            </div>
          );
        })}

        {errors.participants?.message ? (
          <p className="text-sm text-red-600">{errors.participants.message}</p>
        ) : null}
        {errors.participants?.root?.message ? (
          <p className="text-sm text-red-600">{errors.participants.root.message}</p>
        ) : null}
      </fieldset>

      {preview.ok ? (
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="mb-1 font-medium text-slate-700">Split preview</div>
          <ul className="space-y-1">
            {preview.shares.map((s) => (
              <li key={s.userId} className="flex justify-between">
                <span>{memberNameById.get(s.userId) ?? 'Member'}</span>
                <span>
                  {s.formatted} {normalizedCurrency}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : amount ? (
        <p className="text-sm text-amber-700">{preview.message}</p>
      ) : null}

      <button
        type="submit"
        disabled={isSubmitting || members.length === 0}
        className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
      >
        {isSubmitting ? 'Saving...' : 'Save expense'}
      </button>
    </form>
  );
}
