import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { newIdempotencyKey } from '../../lib/uuid.js';
import { formatMinor } from '../expenses/splitPreview.js';
import { useRecordPaymentMutation } from './queries.js';
import { recordPaymentSchema } from './schemas.js';

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function RecordPaymentDialog({
  groupId,
  baseCurrency,
  transfer,
  fromName,
  toName,
  onClose,
  onSuccess,
}) {
  const [idempotencyKey] = useState(() => newIdempotencyKey());
  const [serverError, setServerError] = useState('');
  const recordPaymentMutation = useRecordPaymentMutation(groupId);

  const initialAmount = formatMinor(transfer.amountBaseMinor, baseCurrency);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(recordPaymentSchema),
    defaultValues: {
      amount: initialAmount,
      currency: baseCurrency,
      spentOn: todayUtc(),
      note: '',
    },
  });

  const currency = watch('currency');
  const normalizedCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  const currencyMatchesBase = normalizedCurrency === baseCurrency;

  async function onSubmit(values) {
    setServerError('');
    const payload = {
      fromUserId: String(transfer.fromUser),
      toUserId: String(transfer.toUser),
      amount: values.amount,
      currency: values.currency,
      spentOn: values.spentOn,
      ...(values.note ? { note: values.note } : {}),
    };

    try {
      await recordPaymentMutation.mutateAsync({ payload, idempotencyKey });
      onSuccess?.();
    } catch (err) {
      const code = err?.response?.data?.error?.code;
      if (code === 'IDEMPOTENCY_KEY_REUSED') {
        setServerError(
          'This payment was already recorded with different details. Refresh and try again.',
        );
        return;
      }
      const message = err?.response?.data?.error?.message;
      setServerError(
        typeof message === 'string' && message.trim()
          ? message
          : 'Unable to record payment. Please try again.',
      );
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-payment-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-md rounded bg-white p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h3 id="record-payment-title" className="text-lg font-semibold">
            Record payment
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-slate-600 underline"
          >
            Cancel
          </button>
        </div>

        <p className="mb-4 text-sm text-slate-700">
          {fromName} pays {toName}
        </p>

        {serverError ? (
          <div
            role="alert"
            className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700"
          >
            {serverError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="payment-amount" className="mb-1 block text-sm font-medium">
                Amount
              </label>
              <input
                id="payment-amount"
                type="text"
                inputMode="decimal"
                readOnly={!currencyMatchesBase}
                aria-invalid={Boolean(errors.amount)}
                aria-describedby={errors.amount ? 'payment-amount-error' : undefined}
                {...register('amount')}
                className="w-full rounded border px-3 py-2 read-only:bg-slate-100"
              />
              {!currencyMatchesBase ? (
                <p className="mt-1 text-xs text-slate-500">Amount is in base currency</p>
              ) : null}
              {errors.amount ? (
                <p id="payment-amount-error" className="mt-1 text-sm text-red-600">
                  {errors.amount.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="payment-currency" className="mb-1 block text-sm font-medium">
                Currency
              </label>
              <input
                id="payment-currency"
                type="text"
                maxLength={3}
                aria-invalid={Boolean(errors.currency)}
                aria-describedby={errors.currency ? 'payment-currency-error' : undefined}
                {...register('currency')}
                className="w-full rounded border px-3 py-2 uppercase"
              />
              {errors.currency ? (
                <p id="payment-currency-error" className="mt-1 text-sm text-red-600">
                  {errors.currency.message}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label htmlFor="payment-date" className="mb-1 block text-sm font-medium">
              Date
            </label>
            <input
              id="payment-date"
              type="date"
              aria-invalid={Boolean(errors.spentOn)}
              aria-describedby={errors.spentOn ? 'payment-date-error' : undefined}
              {...register('spentOn')}
              className="w-full rounded border px-3 py-2"
            />
            {errors.spentOn ? (
              <p id="payment-date-error" className="mt-1 text-sm text-red-600">
                {errors.spentOn.message}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="payment-note" className="mb-1 block text-sm font-medium">
              Note
            </label>
            <input
              id="payment-note"
              type="text"
              aria-invalid={Boolean(errors.note)}
              aria-describedby={errors.note ? 'payment-note-error' : undefined}
              {...register('note')}
              className="w-full rounded border px-3 py-2"
            />
            {errors.note ? (
              <p id="payment-note-error" className="mt-1 text-sm text-red-600">
                {errors.note.message}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            {isSubmitting ? 'Recording...' : 'Confirm payment'}
          </button>
        </form>
      </div>
    </div>
  );
}
